import { createGpuGrid } from './GpuGrid'
import { canvas } from './render'
import { type Pattern, type Point } from './pattern'

// Keep the backing store at viewport size, independent of zoom, repeat
// count and device pixel ratio. A stitch texture needs no supersampling.
export class GridSurface {
  private ctx: CanvasRenderingContext2D
  private gpu: ReturnType<typeof createGpuGrid> = null
  private pixels!: ImageData
  private tile!: CanvasPattern
  private p!: Pattern
  private grid = true
  private mirror = false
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
    if (this.gpu) this.gpu.upload(this.pixels)
    else {
      const texture = canvas(this.pixels.width, this.pixels.height)
      texture.getContext('2d')!.putImageData(this.pixels, 0, 0)
      this.tile = this.ctx.createPattern(texture, 'repeat')!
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
  update(p: Pattern, grid: boolean, mirror: boolean) {
    // Build a nearest-neighbor texture once per edit, never per gesture.
    if (this.p?.cells !== p.cells || this.p?.colors !== p.colors) {
      const pixels = new ImageData(p.w, p.h)
      const colors = p.colors.map((c) => parseInt(c.hex.slice(1), 16))
      p.cells.forEach((v, i) => {
        const rgb = colors[v]
        pixels.data[4 * i] = rgb >> 16
        pixels.data[4 * i + 1] = (rgb >> 8) & 255
        pixels.data[4 * i + 2] = rgb & 255
        pixels.data[4 * i + 3] = 255
      })
      this.pixels = pixels
      this.upload()
    }
    this.p = p
    this.grid = grid
    this.mirror = mirror
    if (!this.width) this.resize()
    else this.schedule()
  }
  reset() {
    this.pan = { x: 0, y: 0 }
    this.zoom = 100
    this.schedule()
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
      this.pan.x -= Math.round(this.pan.x / w) * w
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

    if (this.gpu) this.gpu.draw(x, y, u, !!repeat, this.grid, this.mirror)
    else this.paint(x, y, w, h, u)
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
    c.imageSmoothingEnabled = false
    if (!repeat) c.clearRect(0, 0, W, H)
    this.tile.setTransform(new DOMMatrix([u, 0, 0, u, x, y]))
    c.fillStyle = this.tile
    c.fillRect(left, top, right - left, bottom - top)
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
    if (this.mirror) {
      c.strokeStyle = '#322834'
      c.lineWidth = 2
      c.setLineDash([0.35 * u, 0.35 * u])
      c.beginPath()
      for (
        let a = x + w / 2 + Math.ceil((left - x - w / 2) / w) * w;
        a < right;
        a += w
      ) {
        c.moveTo(a, top)
        c.lineTo(a, bottom)
      }
      c.stroke()
      c.setLineDash([])
    }
    if (repeat && this.grid) {
      c.fillStyle = 'rgba(255,253,247,.32)'
      c.beginPath()
      c.rect(0, 0, W, H)
      c.rect(x, y, w, h)
      c.fill('evenodd')
      c.strokeStyle = '#553823'
      c.lineWidth = 2
      c.strokeRect(x, y, w, h)
    }
  }
}
