import type { Pattern, Yarn } from './pattern'

export type Section = { w: number; h: number; colors: Yarn[] }
export type Sections = { axis: 'rows' | 'columns'; parts: Section[] }
export type Region = Section & { x: number; y: number }

export function parts(p: Pattern): Section[] {
  return p.sections?.parts ?? [{ w: p.w, h: p.h, colors: p.colors }]
}

export function regions(p: Pattern): Region[] {
  let offset = 0
  const stacked = p.sections?.axis !== 'columns'
  return parts(p).map((part) => {
    const x = stacked ? 0 : offset
    const y = stacked ? offset : Math.floor((p.h - part.h) / 2)
    offset += stacked ? part.h : part.w
    return { ...part, x, y }
  })
}

// Older saves put -1 padding on both sides of narrower bands.
export function alignSavedRows(p: Pattern): Pattern {
  if (p.sections?.axis !== 'rows') return p
  for (let start = 0; start < p.cells.length; start += p.w) {
    if (p.cells[start] !== -1) continue
    const stitches = p.cells.slice(start, start + p.w).filter((v) => v !== -1)
    p.cells.fill(-1, start, start + p.w)
    stitches.forEach((value, x) => {
      p.cells[start + x] = value
    })
  }
  return p
}

export function eachCell(
  p: Pattern,
  fn: (index: number, section: number) => void,
) {
  regions(p).forEach((r, s) => {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) fn(y * p.w + x, s)
  })
}

export function withColors(p: Pattern, palettes: Yarn[][]): Pattern {
  const sections = p.sections
  if (!sections) return { ...p, colors: palettes[0] }
  return {
    ...p,
    colors: palettes[0],
    sections: {
      ...sections,
      parts: sections.parts.map((part, i) => ({
        ...part,
        colors: palettes[i],
      })),
    },
  }
}

export function split(
  p: Pattern,
  index: number,
  axis: Sections['axis'],
  cut: number,
): Pattern {
  const next = parts(p).slice()
  const original = next[index]
  const key = axis === 'rows' ? 'h' : 'w'
  next.splice(
    index,
    1,
    { ...original, [key]: cut },
    { ...original, [key]: original[key] - cut },
  )
  return { ...p, sections: { axis, parts: next } }
}

// Copy each section independently so resizing one band never consumes
// stitches from a neighboring band. -1 represents space outside the fabric.
export function resizeSections(p: Pattern, next: Section[]): Pattern {
  const axis = p.sections!.axis
  const stacked = axis === 'rows'
  const w = stacked
    ? Math.max(...next.map((r) => r.w))
    : next.reduce((n, r) => n + r.w, 0)
  const h = stacked
    ? next.reduce((n, r) => n + r.h, 0)
    : Math.max(...next.map((r) => r.h))
  const result = {
    ...p,
    w,
    h,
    sections: { axis, parts: next },
    cells: Array(w * h).fill(-1),
  }
  const before = regions(p)
  regions(result).forEach((r, i) => {
    const old = before[i]
    const dx = stacked ? 0 : Math.trunc((r.w - old.w) / 2),
      dy = Math.trunc((r.h - old.h) / 2)
    for (let y = 0; y < r.h; y++)
      for (let x = 0; x < r.w; x++) {
        const sx = x - dx,
          sy = y - dy
        result.cells[(y + r.y) * w + x + r.x] =
          sx >= 0 && sx < old.w && sy >= 0 && sy < old.h
            ? p.cells[(sy + old.y) * p.w + sx + old.x]
            : 0
      }
  })
  return result
}

export function merge(p: Pattern, index: number): Pattern {
  const { axis, parts } = p.sections!
  const a = parts[index],
    b = parts[index + 1]
  const next = parts.slice()
  next.splice(index, 2, {
    colors: a.colors,
    w: axis === 'rows' ? Math.max(a.w, b.w) : a.w + b.w,
    h: axis === 'rows' ? a.h + b.h : Math.max(a.h, b.h),
  })
  const result = {
    ...p,
    sections: next.length === 1 ? undefined : { axis, parts: next },
    cells: p.cells.slice(),
  }
  eachCell(result, (i) => {
    if (result.cells[i] === -1) result.cells[i] = 0
  })
  return result
}

// Resolve the stacking axis first. Each band has its own period on the
// perpendicular axis, including when a stroke crosses a seam.
export function locate(
  p: Pattern,
  bounds: Region[],
  x: number,
  y: number,
  editRepeats = false,
) {
  const stacked = p.sections?.axis !== 'columns'
  const axis = stacked ? y : x
  const length = stacked ? p.h : p.w
  const coordinate = ((axis % length) + length) % length
  const section = bounds.findIndex((r) =>
    stacked ? coordinate < r.y + r.h : coordinate < r.x + r.w,
  )
  const r = bounds[section]
  const cross = (stacked ? x : y) - (stacked ? r.x : r.y)
  const period = stacked ? r.w : r.h
  if (
    !(p.repeats?.visible && editRepeats) &&
    (cross < 0 || cross >= period || axis < 0 || axis >= length)
  )
    return null
  const local = ((cross % period) + period) % period
  const sx = stacked ? r.x + local : coordinate
  const sy = stacked ? coordinate : r.y + local
  return { x: sx, y: sy, index: sy * p.w + sx, section }
}
