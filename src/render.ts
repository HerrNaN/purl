import { wrap, type Pattern } from './pattern'
import { regions, eachCell } from './sections'
import { symbol, drawSymbol } from './symbols'

export const fabrics = ['Knit', 'Weave', 'Cross-stitch'] as const
export type Fabric = (typeof fabrics)[number]
export function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

// Shade two curved yarn strands per stitch, with a small twist in the fibers.
function stitch(hex: string, size: number, knit: boolean, odd: boolean) {
  const tile = canvas(size, size)
  const ctx = tile.getContext('2d')!
  const image = ctx.createImageData(size, size)
  const rgb = hex
    .slice(1)
    .match(/../g)!
    .map((v) => parseInt(v, 16))
  let seed = 131
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size - 0.5,
        y = (j + 0.5) / size
      let d: number, along: number, shadow: number
      if (knit) {
        const offset = 0.24 + 0.13 * Math.cos(y * Math.PI)
        const other = y < 0.5 ? y + 1 : y - 1
        const inner = (Math.abs(x) - offset) / 0.216
        const outer =
          (Math.abs(x) - (0.24 + 0.13 * Math.cos(other * Math.PI))) / 0.216
        d = inner
        along = y
        shadow = 1 - 0.23 * Math.pow(Math.abs(y * 2 - 1), 3)
        if (Math.abs(inner) > 0.9 && Math.abs(outer) < Math.abs(inner)) {
          d = outer
          along = other
          shadow = 0.72
        }
        if (x < 0) d = -d
      } else {
        d = (odd ? x : y - 0.5) * 2.12
        along = odd ? y : x + 0.5
        shadow = 1 - 0.36 * Math.pow(Math.abs(along * 2 - 1), 3)
      }
      seed = (seed * 16807) % 2147483647
      const fiber = (seed / 2147483647 - 0.5) * 0.135
      const twist =
        Math.sin(along * 20 + d * 3) * 0.07 +
        Math.sin(d * 37 + along * 22) * 0.036
      const light =
        shadow *
        (0.49 +
          0.58 * Math.sqrt(Math.max(0, 1 - d * d)) -
          0.12 * d +
          twist +
          fiber)
      const index = (j * size + i) * 4
      rgb.forEach(
        (v, k) =>
          (image.data[index + k] = v * light + Math.max(0, light - 0.92) * 32),
      )
      image.data[index + 3] = 255
    }
  ctx.putImageData(image, 0, 0)
  return tile
}

// Aida cloth has a hole at each corner. The two diagonal bundles of
// floss narrow as they enter those holes, with the same leg on top throughout.
function crossStitch(size: number, cloth: string, floss?: string) {
  const n = Math.max(size, 24)
  const tile = canvas(n, n)
  const ctx = tile.getContext('2d')!
  const pixels = ctx.createImageData(n, n)
  const rgb = (hex: string) =>
    hex
      .slice(1)
      .match(/../g)!
      .map((c) => parseInt(c, 16))
  const base = rgb(cloth),
    thread = floss && rgb(floss)
  const tau = Math.PI * 2
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n - 0.5,
        y = (j + 0.5) / n - 0.5
      const hole = Math.hypot(0.5 - Math.abs(x), 0.5 - Math.abs(y))
      const weave = Math.cos(tau * 4 * x) * Math.cos(tau * 4 * y)
      let color = base
      let light =
        (0.945 + 0.035 * weave + 0.023 * Math.sin(tau * 8 * (x + y))) *
        Math.min(1, 0.38 + hole * 5)
      let sheen = 0
      if (thread) {
        for (const sign of [-1, 1]) {
          const along = x + sign * y
          const across = (x - sign * y) / (0.255 - 0.14 * along * along)
          const d = Math.abs(across)
          if (d > 1) {
            if (d < 1.38) light *= 0.65 + (0.35 * (d - 1)) / 0.38
            continue
          }
          color = thread
          const fibers =
            0.07 * Math.cos(11 * across + along * 2) +
            0.04 * Math.sin(37 * across + along * 6)
          const curve = Math.sqrt(1 - d * d)
          light =
            (0.6 + 0.47 * curve - 0.08 * across + fibers) *
            (1 - 0.32 * along * along)
          sheen = curve * (10 + fibers * 85)
        }
      }
      const index = (j * n + i) * 4
      for (let k = 0; k < 3; k++)
        pixels.data[index + k] = color[k] * light + sheen
      pixels.data[index + 3] = 255
    }
  ctx.putImageData(pixels, 0, 0)
  return tile
}

export function fabric(
  c: HTMLCanvasElement,
  p: Pattern,
  mode: Fabric,
  maxSize = 3600,
) {
  const knit = mode === 'Knit'
  const copies = p.repeats?.visible ? 3 : 1
  const columns = p.w * copies,
    rows = p.h * copies
  const size = Math.max(
    1,
    Math.min(48, Math.floor(maxSize / Math.max(columns, rows))),
  )
  const height = knit ? Math.round(size * 0.81) : size
  c.width = size * columns
  c.height = height * rows
  const ctx = c.getContext('2d')!
  const weave = mode === 'Weave'
  const bounds = regions(p)
  const cache = new Map<string, HTMLCanvasElement[]>()
  const tiles = bounds.map(({ colors }) =>
    colors.map(({ hex }, i) => {
      const cloth = colors[0].hex
      const key = mode === 'Cross-stitch' ? cloth + (i === 0 ? '' : hex) : hex
      const existing = cache.get(key)
      if (existing) return existing
      const tile =
        mode === 'Cross-stitch'
          ? crossStitch(size, cloth, i === 0 ? undefined : hex)
          : stitch(hex, size, knit, false)
      const pair = weave ? [tile, stitch(hex, size, false, true)] : [tile]
      cache.set(key, pair)
      return pair
    }),
  )
  ctx.imageSmoothingQuality = 'high'
  if (p.sections) {
    const stacked = p.sections.axis === 'rows'
    const center = Math.floor(copies / 2)
    bounds.forEach((r, s) => {
      for (let j = 0; j < copies; j++) {
        const left = stacked ? (copies === 1 ? r.x : 0) : j * p.w + r.x
        const top = stacked ? j * p.h + r.y : copies === 1 ? r.y : 0
        const right = stacked && copies > 1 ? columns : left + r.w
        const bottom = !stacked && copies > 1 ? rows : top + r.h
        for (let y = top; y < bottom; y++)
          for (let x = left; x < right; x++) {
            const sx = stacked ? wrap(x, r.w) : x - j * p.w
            const sy = r.y + wrap(y - (stacked ? j : center) * p.h - r.y, r.h)
            const v = p.cells[sy * p.w + sx]
            ctx.drawImage(
              tiles[s][v][weave ? (x + y) % 2 : 0],
              x * size,
              y * height,
              size,
              height,
            )
          }
      }
    })
    return
  }
  // Odd-width or odd-height weave motifs alternate over two repeats.
  const nx = weave && p.w % 2 && copies > 1 ? 2 : 1
  const ny = weave && p.h % 2 && copies > 1 ? 2 : 1
  ctx.imageSmoothingQuality = 'high'
  for (let dy = 0; dy < ny; dy++)
    for (let dx = 0; dx < nx; dx++) {
      p.cells.forEach((v, i) => {
        const x = (i % p.w) + dx * p.w,
          y = Math.floor(i / p.w) + dy * p.h
        ctx.drawImage(
          tiles[0][v][weave ? (x + y) % 2 : 0],
          x * size,
          y * height,
          size,
          height,
        )
      })
    }
  repeatCanvas(
    ctx,
    p.w * nx * size,
    p.h * ny * height,
    columns * size,
    rows * height,
  )
}

function repeatCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  totalW: number,
  totalH: number,
) {
  // Copy the initial block in place, clipping the last partial block.
  for (let x = w; x < totalW; x += w) {
    const width = Math.min(w, totalW - x)
    ctx.drawImage(ctx.canvas, 0, 0, width, h, x, 0, width, h)
  }
  for (let y = h; y < totalH; y += h) {
    const height = Math.min(h, totalH - y)
    ctx.drawImage(ctx.canvas, 0, 0, totalW, height, 0, y, totalW, height)
  }
}

export function chart(p: Pattern, symbols = false) {
  const bounds = regions(p)
  const counts = bounds.map((r) => r.colors.map(() => 0))
  const keyRows = p.colors.length + (p.sections ? 1 : 0)
  const keyCols = Math.min(
    bounds.length,
    Math.max(
      1,
      Math.floor((p.w * 32) / 385),
      Math.ceil((bounds.length * keyRows) / 200),
    ),
  )
  const keyWidth = Math.max(385, Math.floor((p.w * 32) / keyCols))

  const { w: columns, h: rows } = p
  const s = 32,
    pad = 54
  const c = canvas(
    Math.max(560, keyWidth * keyCols + 2 * pad, columns * s + 2 * pad),
    rows * s + pad * 3 + keyRows * Math.ceil(bounds.length / keyCols) * 36,
  )
  const ctx = c.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = '#252320'
  ctx.font = 'bold 24px sans-serif'
  ctx.fillText(p.title, pad, 40, c.width - pad * 2)
  const top = 92
  ctx.translate(pad, top)
  eachCell(p, (i, section) => {
    const v = p.cells[i]
    counts[section][v]++
    const x = (i % p.w) * s,
      y = Math.floor(i / p.w) * s
    if (symbols) drawSymbol(ctx, symbol(p, v), x, y, s)
    else {
      ctx.fillStyle = bounds[section].colors[v].hex
      ctx.fillRect(x, y, s, s)
    }
  })
  ctx.fillStyle = '#333'
  ctx.textBaseline = 'alphabetic'
  ctx.font = '15px sans-serif'
  ctx.textAlign = 'center'
  for (let axis = 0; axis < 2; axis++) {
    const n = axis ? rows : columns
    for (let i = 0; i <= n; i++) {
      const a = i * s
      ctx.strokeStyle = i && (n - i) % 5 ? '#0003' : '#0008'
      ctx.beginPath()
      ctx.moveTo(axis ? 0 : a, axis ? a : 0)
      ctx.lineTo(axis ? columns * s : a, axis ? a : rows * s)
      ctx.stroke()
      ctx.fillStyle = '#333'
      if (i < n)
        ctx.fillText(
          String(n - i),
          axis ? -22 : a + s / 2,
          axis ? a + s / 2 + 5 : -10,
        )
    }
  }
  if (p.sections) {
    // Leave the areas outside narrower sections uncharted.
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, p.w * s, p.h * s)
    for (const r of bounds) ctx.rect(r.x * s, r.y * s, r.w * s, r.h * s)
    ctx.fillStyle = 'white'
    ctx.fill('evenodd')
    ctx.restore()
    bounds.forEach((r) => {
      ctx.strokeStyle = '#46362a'
      ctx.lineWidth = 3
      ctx.strokeRect(r.x * s, r.y * s, r.w * s, r.h * s)
    })
  }
  ctx.translate(0, rows * s + 32)
  bounds.forEach((r, section) => {
    ctx.save()
    ctx.translate(
      (section % keyCols) * keyWidth,
      Math.floor(section / keyCols) * keyRows * 36,
    )
    ctx.textAlign = 'left'
    if (p.sections) {
      ctx.font = 'bold 16px sans-serif'
      ctx.fillText(
        'Section ' + (section + 1) + ' · ' + r.w + ' × ' + r.h,
        0,
        18,
      )
      ctx.translate(0, 36)
    }
    r.colors.forEach(({ hex, name }, i) => {
      if (symbols) drawSymbol(ctx, symbol(p, i), 0, i * 36, 26)
      const x = symbols ? 34 : 0
      ctx.fillStyle = hex
      ctx.fillRect(x, i * 36, 24, 24)
      ctx.fillStyle = '#333'
      ctx.font = '16px sans-serif'
      ctx.textBaseline = 'alphabetic'
      ctx.textAlign = 'left'
      ctx.fillText(
        name + '   ' + hex + '   ·   ' + counts[section][i] + ' stitches',
        x + 36,
        i * 36 + 18,
        keyWidth - x - 45,
      )
    })
    ctx.restore()
  })
  return c
}
