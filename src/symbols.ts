import type { Pattern } from './pattern'

const defaults = Array.from(
  '·×●▲◆■+○□△★♥◇✳=∕ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
)

export function symbol(p: Pattern, index: number) {
  return p.symbols?.[index] ?? defaults[index] ?? String(index)
}

export function drawSymbol(
  ctx: CanvasRenderingContext2D,
  mark: string,
  x: number,
  y: number,
  size: number,
) {
  ctx.fillStyle = '#332f29'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `600 ${size * 0.69}px system-ui, sans-serif`
  ctx.fillText(mark, x + size / 2, y + size * 0.51, size * 0.84)
}

// Each symbol occupies a square in a small texture shared by all repeats.
export const glyphSize = 48
export function symbolAtlas(p: Pattern) {
  const c = document.createElement('canvas')
  const side = Math.ceil(Math.sqrt(p.colors.length))
  c.width = c.height = side * glyphSize
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fffdf7'
  ctx.fillRect(0, 0, c.width, c.height)
  p.colors.forEach((_, i) =>
    drawSymbol(
      ctx,
      symbol(p, i),
      (i % side) * glyphSize,
      Math.floor(i / side) * glyphSize,
      glyphSize,
    ),
  )
  return c
}
