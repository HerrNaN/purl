import { useState, useRef, type PointerEvent, type WheelEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  Rows2,
  Columns2,
  GripHorizontal,
  GripVertical,
  Check,
  X,
  Scissors,
  Combine,
} from 'lucide-react'
import {
  parts,
  regions,
  merge,
  resizeSections,
  split,
  type Sections,
} from './sections'
import type { Pattern } from './pattern'

export function SectionPicker({
  pattern,
  index,
  select,
}: {
  pattern: Pattern
  index: number
  select: (index: number) => void
}) {
  return (
    <select
      aria-label="Active section"
      value={index}
      onChange={(e) => select(+e.target.value)}
    >
      {parts(pattern).map((part, i) => (
        <option key={i} value={i}>
          Section {i + 1} · {part.w} × {part.h}
        </option>
      ))}
    </select>
  )
}

type Drag = {
  id: number
  mode: 'cut' | 'w' | 'h'
  x: number
  y: number
  unit: number
  initial: number
}

export function SectionEditor({
  pattern: p,
  index,
  select,
  commit,
  layer,
  wheel,
  done,
}: {
  pattern: Pattern
  index: number
  select: (i: number) => void
  commit: (next: Pattern) => void
  layer: HTMLElement
  wheel: (event: WheelEvent) => void
  done: () => void
}) {
  const bounds = regions(p)
  const part = bounds[index]
  const [axis, setAxis] = useState<Sections['axis']>(
    p.sections?.axis ?? (p.h > 1 ? 'rows' : 'columns'),
  )
  const stacked = axis === 'rows'
  const length = stacked ? part.h : part.w
  const [splitting, setSplitting] = useState(!p.sections)
  const [cut, setCut] = useState(Math.max(1, Math.floor(length / 2)))
  const [width, setWidth] = useState(part.w)
  const [height, setHeight] = useState(part.h)
  const maxW = stacked ? 120 : 120 - p.w + part.w
  const maxH = stacked ? 120 - p.h + part.h : 120
  const siblingHeight = Math.max(
    0,
    ...bounds.map((r, i) => (i === index ? 0 : r.h)),
  )
  const valid =
    Number.isInteger(width) &&
    width > 0 &&
    width <= maxW &&
    Number.isInteger(height) &&
    height > 0 &&
    height <= maxH
  const changed = width !== part.w || height !== part.h
  const validCut = Number.isInteger(cut) && cut > 0 && cut < length
  const drag = useRef<Drag | null>(null)

  function resize(w: number, h: number) {
    if (w === part.w && h === part.h) return
    const list = parts(p).slice()
    list[index] = { ...list[index], w, h }
    commit(resizeSections(p, list))
  }
  function divide() {
    if (!validCut) return
    commit(split(p, index, axis, cut))
    select(index + 1)
  }
  function join() {
    const first = Math.min(index, bounds.length - 2)
    if (
      confirm(
        `Merge sections ${first + 1} and ${first + 2} using section ${first + 1}’s colors?`,
      )
    ) {
      commit(merge(p, first))
      select(first)
      if (bounds.length === 2) done()
    }
  }
  function cancel() {
    if (!p.sections) return done()
    setSplitting(false)
    setWidth(part.w)
    setHeight(part.h)
  }
  function updateDrag(e: PointerEvent, d: Drag) {
    const horizontal = d.mode === 'cut' ? !stacked : d.mode === 'w'
    const delta = horizontal ? e.clientX - d.x : e.clientY - d.y
    const max = d.mode === 'cut' ? length - 1 : horizontal ? maxW : maxH
    let size = d.initial + delta / d.unit
    if (d.mode === 'h' && !stacked) {
      // A centered column grows at both ends until it is the tallest.
      const bottom = size + Math.max(0, siblingHeight - d.initial) / 2
      size = bottom - Math.max(0, siblingHeight - bottom)
    }
    const n = Math.min(max, Math.max(1, Math.round(size)))
    if (d.mode === 'cut') setCut(n)
    else if (horizontal) setWidth(n)
    else setHeight(n)
    return n
  }
  function start(e: PointerEvent, mode: Drag['mode']) {
    if (e.button !== 0 || drag.current || (!splitting && !valid)) return
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    const box = layer.getBoundingClientRect()
    const unit = box.width / p.w
    const d = (drag.current = {
      id: e.pointerId,
      mode,
      unit,
      x: mode === 'cut' ? box.x + part.x * unit : e.clientX,
      y: mode === 'cut' ? box.y + part.y * unit : e.clientY,
      initial: mode === 'cut' ? 0 : mode === 'w' ? width : height,
    })
    if (mode === 'cut') updateDrag(e, d)
  }
  function finish(e: PointerEvent) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (e.type !== 'pointerup') {
      setWidth(part.w)
      setHeight(part.h)
      return
    }
    const n = updateDrag(e, d)
    if (d.mode === 'w') resize(n, height)
    if (d.mode === 'h') resize(width, n)
  }
  const splitLabel = stacked ? 'Rows from top' : 'Stitches from left'
  const line = (100 * cut) / length + '%'
  return (
    <>
      {createPortal(
        <div
          className="sectionOverlay"
          onWheel={wheel}
          onPointerMove={(e) => {
            const d = drag.current
            if (d && d.id === e.pointerId) updateDrag(e, d)
          }}
          onPointerUp={finish}
          onPointerCancel={finish}
          onLostPointerCapture={finish}
        >
          {bounds.map((r, i) => {
            const active = index === i
            const preview = active && changed && valid
            const w = preview ? width : r.w
            const h = preview ? height : r.h
            const y =
              preview && !stacked
                ? Math.max(0, Math.floor((siblingHeight - h) / 2))
                : r.y
            return (
              <div
                key={i}
                className={
                  'band' +
                  (active ? ' selected' : '') +
                  (preview ? ' sizing' : '')
                }
                style={{
                  left: (r.x / p.w) * 100 + '%',
                  top: (y / p.h) * 100 + '%',
                  width: (w / p.w) * 100 + '%',
                  height: (h / p.h) * 100 + '%',
                }}
              >
                <button
                  className="bandFace"
                  aria-label={`Select section ${i + 1}`}
                  aria-pressed={active}
                  onClick={() => {
                    if (!active) select(i)
                  }}
                  onPointerDown={(e) => {
                    if (active && splitting && length > 1) start(e, 'cut')
                  }}
                  style={{
                    cursor:
                      active && splitting
                        ? stacked
                          ? 'row-resize'
                          : 'col-resize'
                        : undefined,
                  }}
                >
                  {p.sections && !(active && splitting) && <span>{i + 1}</span>}
                  {active && splitting && validCut && (
                    <span
                      className={'cutLine ' + axis}
                      style={stacked ? { top: line } : { left: line }}
                    >
                      {stacked ? <GripHorizontal /> : <GripVertical />}
                    </span>
                  )}
                </button>
                {active && !splitting && (
                  <>
                    <button
                      className="edgeHandle rightEdge"
                      aria-label="Drag to resize stitches"
                      title="Drag to resize stitches"
                      onPointerDown={(e) => start(e, 'w')}
                    >
                      <GripVertical />
                    </button>
                    <button
                      className="edgeHandle bottomEdge"
                      aria-label="Drag to resize rows"
                      title="Drag to resize rows"
                      onPointerDown={(e) => start(e, 'h')}
                    >
                      <GripHorizontal />
                    </button>
                  </>
                )}
              </div>
            )
          })}
        </div>,
        layer,
      )}
      <form
        className="sectionBar float"
        aria-label="Section controls"
        onSubmit={(e) => {
          e.preventDefault()
          if (splitting) divide()
          else if (changed && valid) resize(width, height)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            if (splitting || changed) cancel()
            else done()
          }
        }}
      >
        {splitting ? (
          <>
            {!p.sections ? (
              <div className="directions">
                {(['rows', 'columns'] as const).map((direction) => {
                  const rows = direction === 'rows'
                  const size = rows ? part.h : part.w
                  return (
                    <button
                      key={direction}
                      type="button"
                      disabled={size < 2}
                      aria-pressed={axis === direction}
                      onClick={() => {
                        setAxis(direction)
                        setCut(Math.floor(size / 2))
                      }}
                    >
                      {rows ? <Rows2 /> : <Columns2 />}
                      {rows ? 'Top to bottom' : 'Side by side'}
                    </button>
                  )
                })}
              </div>
            ) : (
              <strong>Section {index + 1}</strong>
            )}
            {length > 1 ? (
              <>
                <label>
                  {stacked ? 'Rows' : 'Stitches'}
                  <input
                    aria-label={splitLabel}
                    title={splitLabel}
                    type="number"
                    min={1}
                    max={length - 1}
                    required
                    value={cut || ''}
                    onChange={(e) => setCut(+e.target.value)}
                  />
                </label>
                <button
                  type="submit"
                  className="primary"
                  aria-label="Split section"
                  disabled={!validCut}
                >
                  <Scissors />
                  Split
                </button>
              </>
            ) : (
              <span>At least two cells needed</span>
            )}
            <button
              type="button"
              aria-label="Cancel"
              title="Cancel"
              onClick={cancel}
            >
              <X />
            </button>
          </>
        ) : (
          <>
            <select
              aria-label="Section to edit"
              value={index}
              onChange={(e) => select(+e.target.value)}
            >
              {bounds.map((_, i) => (
                <option key={i} value={i}>
                  Section {i + 1}
                </option>
              ))}
            </select>
            <div className="sectionSize">
              <input
                type="number"
                min={1}
                max={maxW}
                required
                aria-label="Stitches"
                title="Stitches"
                value={width || ''}
                onChange={(e) => setWidth(+e.target.value)}
              />
              ×
              <input
                type="number"
                min={1}
                max={maxH}
                required
                aria-label="Rows"
                title="Rows"
                value={height || ''}
                onChange={(e) => setHeight(+e.target.value)}
              />
            </div>
            {changed ? (
              <>
                <button className="primary" type="submit" disabled={!valid}>
                  <Check />
                  Apply
                </button>
                <button
                  type="button"
                  aria-label="Cancel"
                  title="Cancel"
                  onClick={cancel}
                >
                  <X />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={length < 2}
                  onClick={() => setSplitting(true)}
                >
                  <Scissors />
                  Split
                </button>
                <button
                  type="button"
                  title={
                    index === bounds.length - 1
                      ? 'Merge with previous section'
                      : 'Merge with next section'
                  }
                  onClick={join}
                >
                  <Combine />
                  Merge
                </button>
                <button type="button" className="primary" onClick={done}>
                  Done
                </button>
              </>
            )}
          </>
        )}
        <div className="sectionHint">
          {splitting
            ? length > 1 &&
              'Drag the line or tap the grid to position the split.'
            : !valid
              ? `Choose 1–${maxW} stitches and 1–${maxH} rows.`
              : changed
                ? 'Shrinking a section can crop stitches.'
                : 'Select a section and drag its handles to resize.'}
        </div>
      </form>
    </>
  )
}
