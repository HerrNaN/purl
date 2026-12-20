import { regions, locate, type Sections } from './sections'
export type Yarn = { name: string; hex: string }
export type Pattern = {
  sections?: Sections
  showSymbols?: boolean
  symbols?: string[]
  repeats?: { visible: boolean }
  id: string
  title: string
  w: number
  h: number
  colors: Yarn[]
  cells: number[]
}
// Coordinates left of or above the original grid can be negative.
export function wrap(value: number, period: number) {
  return ((value % period) + period) % period
}

export const palette = [
  { name: 'Oat Milk', hex: '#fff6e2' },
  { name: 'Poppy', hex: '#df503c' },
  { name: 'Blush', hex: '#f49b83' },
  { name: 'Marigold', hex: '#f3b443' },
  { name: 'Sage', hex: '#83a177' },
  { name: 'Evergreen', hex: '#30634f' },
]

export function patternId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-')
}

export function blank(
  title: string,
  w: number,
  h: number,
  colors = palette,
): Pattern {
  return { id: patternId(), title, w, h, colors, cells: Array(w * h).fill(0) }
}

export function sample() {
  const p = blank('Alpine Bloom', 41, 35)
  // Each line contains the left half, including the center stitch.
  const flower = [
    '.....................',
    '.........Y..........R',
    '....Y...YYY.....R..RR',
    '...YYY...Y......RR.RR',
    '....Y.......G...RRRRR',
    '...........GGG..RRRPP',
    '..R..R..R...G...RRRPP',
    '..RR.R.RR........RRRP',
    '..RRRRRRR.........RRR',
    '..RRPPPRR........GGGG',
    '...RRRRR...gg......GG',
    '....GGG....gggg.....G',
    '.....G......gggg....G',
    '.....G...gg...ggG...G',
    '.gg..G..ggg......G..G',
    '.ggg.G.gg.........G.G',
    '..ggGGG............GG',
    '.....GG....Y........G',
    '......GG..YYY..gg...G',
    '...Y...GG..Y...ggg..G',
    '..YYY...GG......ggg.G',
    '...Y.....GGGGGGGGGGGG',
    '.......ggg..........G',
    '......ggg.....R.....G',
    '.............RRR....G',
    '..............R......',
    '.....................',
  ]
  const border = [
    '....R.......R.......R',
    '.G.RRR.G.G.RRR.G.G.RR',
    'GGG.R.GGGGG.R.GGGGG.R',
    '.G..Y..G.G..Y..G.G..Y',
  ]
  const rows = [...border, ...flower, ...border.slice().reverse()]
  p.cells = rows.flatMap((row) =>
    [...row, ...[...row].reverse().slice(1)].map((c) => '.RPYgG'.indexOf(c)),
  )
  return p
}

export function resized(p: Pattern, w: number, h: number): Pattern {
  const cells = Array(w * h).fill(0)
  const dx = Math.trunc((w - p.w) / 2),
    dy = Math.trunc((h - p.h) / 2)
  p.cells.forEach((v, i) => {
    const x = (i % p.w) + dx,
      y = Math.floor(i / p.w) + dy
    if (x >= 0 && x < w && y >= 0 && y < h) cells[x + y * w] = v
  })
  return { ...p, w, h, cells }
}

export type Point = { x: number; y: number }
export type Mirroring = { horizontal: boolean; vertical: boolean }
export const noMirroring: Mirroring = { horizontal: false, vertical: false }

export function paint(
  p: Pattern,
  a: Point,
  b: Point,
  color: number,
  tool: string,
  mirror: Mirroring,
  editRepeats = false,
) {
  const { w } = p,
    cells = p.cells.slice()
  const bounds = regions(p)
  const mark = (x: number, y: number) => {
    // Wrap each mark after interpolation so strokes can cross tile boundaries.
    const hit = locate(p, bounds, x, y, editRepeats)
    if (!hit) return
    cells[hit.index] = color
    const r = bounds[hit.section]
    const mx = 2 * r.x + r.w - 1 - hit.x
    const my = 2 * r.y + r.h - 1 - hit.y
    if (mirror.horizontal) cells[hit.y * w + mx] = color
    if (mirror.vertical) cells[my * w + hit.x] = color
    if (mirror.horizontal && mirror.vertical) cells[my * w + mx] = color
  }
  if (tool === 'Fill') {
    const hit = locate(p, bounds, b.x, b.y, editRepeats)
    if (!hit) return p
    const stack = [hit.index]
    const prior = cells[hit.index]
    if (prior === color) return p
    const r = bounds[hit.section]
    const region = new Set<number>()
    while (stack.length) {
      const i = stack.pop()!
      if (region.has(i) || cells[i] !== prior) continue
      region.add(i)
      const x = i % w,
        y = Math.floor(i / w)
      if (x > r.x) stack.push(i - 1)
      if (x < r.x + r.w - 1) stack.push(i + 1)
      if (y > r.y) stack.push(i - w)
      if (y < r.y + r.h - 1) stack.push(i + w)
    }
    region.forEach((i) => mark(i % w, Math.floor(i / w)))
  } else if (tool === 'Rectangle') {
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) {
      mark(x, a.y)
      mark(x, b.y)
    }
    for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) {
      mark(a.x, y)
      mark(b.x, y)
    }
  } else {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      n = Math.max(1, Math.abs(dx), Math.abs(dy))
    for (let i = 0; i <= n; i++)
      mark(Math.round(a.x + (i * dx) / n), Math.round(a.y + (i * dy) / n))
  }
  return { ...p, cells }
}
