import { createGpuGrid } from './GpuGrid'
import { glyphSize, symbolAtlas } from './symbols'
import { eachCell, parts, regions } from './sections'
import { canvas } from './render'
import { noMirroring, type Mirroring, type Pattern, type Point } from './pattern'

// Keep the backing store at viewport size, independent of zoom, repeat
// count and device pixel ratio. A stitch texture needs no supersampling.
export class GridSurface {
  private ctx: CanvasRenderingContext2D
  private gpu: ReturnType<typeof createGpuGrid> = null
  private atlas?: HTMLCanvasElement
  private side = 0
  private pixels!: ImageData
  private tiles: CanvasPattern[] = []
  private tileScale = 1
  private dots?: CanvasPattern
  private dotSpacing = 0
  private p!: Pattern
  private grid = true
  private mirror = noMirroring
  private zoom = 100
  private pan = { x: 0, y: 0 }
  private center = { x: 0, y: 0 }
  private origin = { x: 0, y: 0 }
  private fitUnit = 1
  private unit = 1
  private frame = 0
  private observer: ResizeObserver
  private left = 0
  private top = 0
  private width = 0
  private height = 0

  constructor(
    private surface: HTMLCanvasElement,
    private gpuCanvas: HTMLCanvasElement,
    private area: HTMLElement,
    private sheet: HTMLElement,
    private zoomLabel: HTMLButtonElement,
    private zoomOut: HTMLButtonElement,
    private zoomIn: HTMLButtonElement,
    private onRenderer: (name: string) => void,
  ) {
    this.ctx = surface.getContext('2d')!
    gpuCanvas.addEventListener('webglcontextlost', this.lost)
    gpuCanvas.addEventListener('webglcontextrestored', this.restore)
    this.restore()
    this.observer = new ResizeObserver(this.resize)
    this.observer.observe(area)
    this.observer.observe(surface.parentElement!)
    window.addEventListener('resize', this.resize)
  }
  private lost = (event: Event) => {
    event.preventDefault()
    this.gpu = null
    this.selectRenderer()
  }
  private restore = () => {
    this.gpu = createGpuGrid(this.gpuCanvas)
    this.gpu?.setSymbols(this.atlas, this.side)
    this.selectRenderer()
  }
  private selectRenderer() {
    this.gpuCanvas.hidden = !this.gpu
    this.surface.hidden = !!this.gpu
    const name = this.gpu ? 'WebGL 2' : 'Canvas 2D'
    this.surface.dataset.renderer = name
    this.onRenderer(name)
    if (this.pixels) {
      this.ctx.clearRect(0, 0, this.width, this.height)
      this.upload()
      this.schedule()
    }
  }
  private upload() {
    if (this.gpu) {
      this.gpu.setSections(this.p)
      this.gpu.upload(this.pixels)
    } else {
      const { width, height, data } = this.pixels
      const scale = (this.tileScale = this.atlas ? 20 : 1)
      const texture = canvas(width * scale, height * scale)
      const ctx = texture.getContext('2d')!
      if (this.atlas) {
        for (let i = 0; i < width * height; i++) {
          if (!data[i * 4 + 3]) continue
          ctx.drawImage(
            this.atlas,
            data[i * 4] * glyphSize,
            data[i * 4 + 1] * glyphSize,
            glyphSize,
            glyphSize,
            (i % width) * scale,
            Math.floor(i / width) * scale,
            scale,
            scale,
          )
        }
      } else ctx.putImageData(this.pixels, 0, 0)
      this.tiles = regions(this.p).map((r) => {
        if (!this.p.sections) return this.ctx.createPattern(texture, 'repeat')!
        const part = canvas(r.w * scale, r.h * scale)
        part.getContext('2d')!.drawImage(texture, -r.x * scale, -r.y * scale)
        return this.ctx.createPattern(part, 'repeat')!
      })
    }
  }
  destroy() {
    this.gpuCanvas.removeEventListener('webglcontextlost', this.lost)
    this.gpuCanvas.removeEventListener('webglcontextrestored', this.restore)
    this.gpu?.destroy()
    this.observer.disconnect()
    window.removeEventListener('resize', this.resize)
    cancelAnimationFrame(this.frame)
  }
  private resize = () => {
    const bounds = this.surface.parentElement!.getBoundingClientRect()
    const area = this.area.getBoundingClientRect()
    this.left = bounds.left
    this.top = bounds.top
    this.center = {
      x: area.left - this.left + area.width / 2,
      y: area.top - this.top + area.height / 2,
    }
    this.fitUnit =
      Math.min(36, area.width / this.p.w, area.height / this.p.h) || 1
    this.surface.width = this.width = Math.ceil(bounds.width)
    this.surface.height = this.height = Math.ceil(bounds.height)
    this.gpuCanvas.width = this.width
    this.gpuCanvas.height = this.height
    this.draw()
  }
  update(p: Pattern, grid: boolean, mirror: Mirroring, symbols: boolean) {
    const resized = this.p && (this.p.w !== p.w || this.p.h !== p.h)
    const fit = resized && !p.sections && !this.p.sections
    if (resized && !fit) {
      // Keep the grid origin fixed as section edges move under the pointer.
      this.pan.x += ((p.w - this.p.w) * this.unit) / 2
      this.pan.y += ((p.h - this.p.h) * this.unit) / 2
    }
    const changed =
      symbols !== !!this.atlas ||
      p.symbols !== this.p?.symbols ||
      p.colors.length !== this.p?.colors.length
    if (changed) {
      this.atlas = symbols ? symbolAtlas(p) : undefined
      this.side = this.atlas ? this.atlas.width / glyphSize : 0
      this.gpu?.setSymbols(this.atlas, this.side)
    }
    // Build a nearest-neighbor texture once per edit, never per gesture.
    if (
      changed ||
      this.p?.cells !== p.cells ||
      this.p?.colors !== p.colors ||
      this.p.sections !== p.sections
    ) {
      const pixels = new ImageData(p.w, p.h)
      const colors = parts(p).map((part) =>
        part.colors.map((c) => parseInt(c.hex.slice(1), 16)),
      )
      eachCell(p, (i, section) => {
        const v = p.cells[i]
        if (symbols) {
          pixels.data[4 * i] = v % this.side
          pixels.data[4 * i + 1] = Math.floor(v / this.side)
        } else {
          const rgb = colors[section][v]
          pixels.data[4 * i] = rgb >> 16
          pixels.data[4 * i + 1] = (rgb >> 8) & 255
          pixels.data[4 * i + 2] = rgb & 255
        }
        pixels.data[4 * i + 3] = 255
      })
      this.p = p
      this.pixels = pixels
      this.upload()
    }
    this.p = p
    this.grid = grid
    this.mirror = mirror
    if (fit) this.reset()
    else if (!this.width) this.resize()
    else this.schedule()
  }
  reset() {
    this.pan = { x: 0, y: 0 }
    this.zoom = 100
    this.resize()
  }
  zoomBy(delta: number) {
    this.zoom = Math.max(25, Math.min(800, this.zoom + delta))
    this.schedule()
  }
  move(dx: number, dy: number) {
    this.pan.x += dx
    this.pan.y += dy
    this.schedule()
  }
  point(clientX: number, clientY: number): Point {
    return {
      x: Math.floor((clientX - this.left - this.origin.x) / this.unit),
      y: Math.floor((clientY - this.top - this.origin.y) / this.unit),
    }
  }
  private schedule() {
    if (!this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0
        this.draw()
      })
  }
  private draw() {
    const u = (this.unit = (this.fitUnit * this.zoom) / 100)
    const w = u * this.p.w,
      h = u * this.p.h
    const repeat = this.p.repeats?.visible
    if (repeat) {
      if (this.p.sections?.axis !== 'rows')
        this.pan.x -= Math.round(this.pan.x / w) * w
      if (this.p.sections?.axis !== 'columns')
        this.pan.y -= Math.round(this.pan.y / h) * h
    }
    const x = this.center.x + this.pan.x - w / 2
    const y = this.center.y + this.pan.y - h / 2
    this.origin = { x, y }
    const style = this.sheet.style
    style.transform = `translate3d(${x}px,${y}px,0)`
    style.width = w + 'px'
    style.height = h + 'px'
    const label = Math.round(this.zoom) + '%'
    if (this.zoomLabel.textContent !== label) this.zoomLabel.textContent = label
    const atMin = this.zoom <= 25,
      atMax = this.zoom >= 800
    if (this.zoomOut.disabled !== atMin) this.zoomOut.disabled = atMin
    if (this.zoomIn.disabled !== atMax) this.zoomIn.disabled = atMax

    // Keep dots anchored to stitch coordinates. Fade in the halfway points
    // before halving the spacing so zooming across a level has no jump.
    const spacing = u * 2 ** Math.floor(Math.log2(28 / u))
    const fade = Math.max(0, (spacing - 18) / 10)
    if (this.gpu)
      this.gpu.draw(x, y, u, spacing, fade, !!repeat, this.grid, this.mirror)
    else {
      this.paint(x, y, w, h, u)
      if (!repeat) this.paintDots(x, y, spacing, fade)
    }
  }

  private paintDots(x: number, y: number, spacing: number, fade: number) {
    const c = this.ctx
    // Reuse a single four-dot tile while panning.
    const size = 4 * Math.round(spacing / 2)
    if (!this.dots || this.dotSpacing !== spacing) {
      const tile = canvas(size, size)
      const ctx = tile.getContext('2d')!
      ctx.fillStyle = '#dcd8ce'
      for (let i = 0; i < 4; i++) {
        ctx.globalAlpha = i === 0 ? 1 : fade
        const dx = i % 2 ? 0.75 : 0.25
        const dy = i >= 2 ? 0.75 : 0.25
        ctx.beginPath()
        ctx.arc(size * dx, size * dy, size / spacing, 0, Math.PI * 2)
        ctx.fill()
      }
      this.dots = c.createPattern(tile, 'repeat')!
      this.dotSpacing = spacing
    }
    const scale = spacing / size
    this.dots.setTransform(
      new DOMMatrix([scale, 0, 0, scale, x - spacing / 4, y - spacing / 4]),
    )
    c.save()
    c.globalCompositeOperation = 'destination-over'
    c.imageSmoothingEnabled = true
    c.fillStyle = this.dots
    c.fillRect(0, 0, this.width, this.height)
    c.restore()
  }

  private paint(x: number, y: number, w: number, h: number, u: number) {
    const c = this.ctx,
      W = this.width,
      H = this.height
    const repeat = this.p.repeats?.visible
    const left = repeat ? 0 : x,
      top = repeat ? 0 : y,
      right = repeat ? W : x + w,
      bottom = repeat ? H : y + h
    c.imageSmoothingEnabled = !!this.atlas
    c.clearRect(0, 0, W, H)
    const scale = u / this.tileScale
    const bounds = regions(this.p)
    const stacked = this.p.sections?.axis !== 'columns'
    const cycle = stacked ? h : w
    const first = repeat ? Math.floor(-(stacked ? y : x) / cycle) : 0
    const last = repeat
      ? Math.ceil(((stacked ? H : W) - (stacked ? y : x)) / cycle)
      : 1
    bounds.forEach((r, i) => {
      const ox = x + r.x * u,
        oy = y + r.y * u
      const tw = r.w * u,
        th = r.h * u
      const pattern = this.tiles[i]
      for (let j = first; j < last; j++) {
        const sx = stacked ? ox : ox + j * cycle,
          sy = stacked ? oy + j * cycle : oy
        pattern.setTransform(new DOMMatrix([scale, 0, 0, scale, sx, sy]))
        c.fillStyle = pattern
        const l = repeat && stacked ? 0 : sx,
          t = repeat && !stacked ? 0 : sy
        const width = repeat && stacked ? W : tw,
          height = repeat && !stacked ? H : th
        c.fillRect(l, t, width, height)
        if (this.mirror.horizontal || this.mirror.vertical) {
          c.strokeStyle = '#322834'
          c.lineWidth = 2
          c.setLineDash([0.35 * u, 0.35 * u])
          c.beginPath()
          if (this.mirror.horizontal) {
            for (
              let a = sx + tw / 2 + Math.ceil((l - sx - tw / 2) / tw) * tw;
              a < l + width;
              a += tw
            ) {
              c.moveTo(a, t)
              c.lineTo(a, t + height)
            }
          }
          if (this.mirror.vertical) {
            for (
              let a = sy + th / 2 + Math.ceil((t - sy - th / 2) / th) * th;
              a < t + height;
              a += th
            ) {
              c.moveTo(l, a)
              c.lineTo(l + width, a)
            }
          }
          c.stroke()
          c.setLineDash([])
        }
      }
    })
    c.globalCompositeOperation = 'source-atop'
    if (this.grid && u >= 3) {
      c.fillStyle = 'rgba(72,48,31,.19)'
      for (
        let i = Math.ceil((Math.max(0, left) - x) / u);
        x + i * u < Math.min(W, right);
        i++
      )
        c.fillRect(Math.round(x + i * u), top, 1, bottom - top)
      for (
        let i = Math.ceil((Math.max(0, top) - y) / u);
        y + i * u < Math.min(H, bottom);
        i++
      )
        c.fillRect(left, Math.round(y + i * u), right - left, 1)
    }
    if (repeat && this.grid) {
      c.fillStyle = 'rgba(255,253,247,.32)'
      c.beginPath()
      c.rect(0, 0, W, H)
      for (const r of bounds) c.rect(x + r.x * u, y + r.y * u, r.w * u, r.h * u)
      c.fill('evenodd')
      c.strokeStyle = '#553823'
      c.lineWidth = 2
      for (const r of bounds)
        c.strokeRect(x + r.x * u, y + r.y * u, r.w * u, r.h * u)
    }
    c.globalCompositeOperation = 'source-over'
  }
}
