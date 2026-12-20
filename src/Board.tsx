import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  useEffect,
  type PointerEvent,
  type WheelEvent,
} from 'react'
import {
  Pencil,
  Eraser,
  PaintBucket,
  Pipette,
  Slash,
  Square,
  Hand,
  CaretsToAxisDashedVertical,
  CaretsToAxisDashedHorizontal,
  Minus,
  Plus,
  Maximize,
  Grid2x2,
  Keyboard,
  ChevronDown,
  Settings2,
  PanelsTopLeft,
} from 'lucide-react'
import { SectionEditor } from './SectionsPanel'
import { GridSurface } from './GridSurface'
import { locate, regions } from './sections'
import { paint, type Mirroring, type Pattern, type Point } from './pattern'

export const tools = [
  ['Pencil', Pencil, 'B'],
  ['Eraser', Eraser, 'E'],
  ['Fill', PaintBucket, 'F'],
  ['Eyedropper', Pipette, 'I'],
  ['Line', Slash, 'L'],
  ['Rectangle', Square, 'R'],
  ['Pan', Hand, 'H'],
] as const
type Props = {
  symbols: boolean
  section: number
  focusSection: (i: number) => void
  pattern: Pattern
  commit: (p: Pattern) => void
  active: number
  pick: (i: number) => void
  tool: string
  select: (s: string) => void
  mirror: Mirroring
  toggleMirror: (axis: keyof Mirroring) => void
  setRepeats: (repeats: NonNullable<Pattern['repeats']>) => void
  resize: () => void
  help: () => void
  onRenderer: (name: string) => void
}
type Drag = {
  id: number
  first: Point
  last: Point
  current: Pattern
  mode: string
  color: number
}

// Browser text stays sharp at the display's native resolution. Percentages
// keep each label centered on its stitch without React updates on pan.
const GridAxis = memo(function GridAxis({
  count,
  vertical = false,
}: {
  count: number
  vertical?: boolean
}) {
  const axis = useRef<HTMLDivElement>(null)
  const [step, setStep] = useState(0)
  const [showOne, setShowOne] = useState(false)
  useLayoutEffect(() => {
    const minSpacing = vertical ? 18 : count >= 100 ? 32 : 24
    const observer = new ResizeObserver(([{ contentRect }]) => {
      const unit = (vertical ? contentRect.height : contentRect.width) / count
      const interval =
        [1, 5, 10, 20, 50, 100].find((n) => n * unit >= minSpacing) ?? 100
      setStep(interval)
      setShowOne(unit >= 12)
    })
    observer.observe(axis.current!)
    return () => observer.disconnect()
  }, [count, vertical])
  return (
    <div
      ref={axis}
      aria-hidden="true"
      className={vertical ? 'axis rows' : 'axis columns'}
    >
      {step !== 0 &&
        Array.from({ length: count }, (_, i) => {
          const value = count - i
          if (value % step !== 0 && !(value === 1 && showOne)) return null
          const offset = ((i + 0.5) / count) * 100 + '%'
          return (
            <span
              key={value}
              style={vertical ? { top: offset } : { left: offset }}
            >
              {value}
            </span>
          )
        })}
    </div>
  )
})

export default function Board({
  pattern: p,
  symbols,
  section,
  focusSection,
  commit,
  active,
  pick,
  tool,
  select,
  mirror,
  toggleMirror,
  setRepeats,
  resize,
  help,
  onRenderer,
}: Props) {
  const editingSections = tool === 'Sections'
  const [layer, setLayer] = useState<HTMLDivElement | null>(null)
  const area = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const gpuCanvas = useRef<HTMLCanvasElement>(null)
  const surface = useRef<HTMLCanvasElement>(null)
  const zoomIn = useRef<HTMLButtonElement>(null)
  const zoomOut = useRef<HTMLButtonElement>(null)
  const label = useRef<HTMLButtonElement>(null)
  const view = useRef<GridSurface | null>(null)
  const [grid, setGrid] = useState(true)
  const [hover, setHover] = useState<Point>()
  const [draft, setDraft] = useState<Pattern>()
  const drag = useRef<Drag | null>(null)
  const [space, setSpace] = useState(false)
  const fit = () => {
    setHover(undefined)
    view.current?.reset()
  }
  useLayoutEffect(() => {
    const instance = new GridSurface(
      surface.current!,
      gpuCanvas.current!,
      area.current!,
      sheet.current!,
      label.current!,
      zoomOut.current!,
      zoomIn.current!,
      onRenderer,
    )
    view.current = instance
    return () => {
      instance.destroy()
      view.current = null
    }
  }, [])
  useLayoutEffect(() => {
    view.current!.update(draft || p, grid, mirror, symbols)
  }, [draft, p, grid, mirror, symbols])
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (
        document.querySelector('dialog') ||
        e.target instanceof HTMLInputElement
      )
        return
      if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault()
        setSpace(true)
      }
      if (e.key === '0') fit()
    }
    const up = () => setSpace(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', up)
    }
  }, [])
  const repeating = !!p.repeats?.visible
  const [editable, setEditable] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const options = useRef<HTMLDivElement>(null)
  const optionsButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!optionsOpen) return
    function dismiss(event: Event) {
      if (!options.current?.contains(event.target as Node))
        setOptionsOpen(false)
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOptionsOpen(false)
        optionsButton.current?.focus()
      }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape)
    }
  }, [optionsOpen])
  const { w: columns, h: rows } = p
  function position(e: PointerEvent) {
    return view.current!.point(e.clientX, e.clientY)
  }
  const bounds = regions(p)
  const inside = ({ x, y }: Point) => !!locate(p, bounds, x, y, editable)
  function start(e: PointerEvent<HTMLDivElement>) {
    if (drag.current) return
    const mode =
      editingSections || space || e.button === 1
        ? 'Pan'
        : e.button === 2
          ? 'Eraser'
          : tool
    const first = mode === 'Pan' ? { x: e.clientX, y: e.clientY } : position(e)
    if (mode === 'Pan') setHover(undefined)
    const hit =
      mode === 'Pan' ? null : locate(p, bounds, first.x, first.y, editable)
    if (mode !== 'Pan' && !hit) return
    if (hit && hit.section !== section) focusSection(hit.section)
    if (mode === 'Eyedropper' && hit) {
      pick(p.cells[hit.index])
      return
    }
    const color = mode === 'Eraser' ? 0 : active
    const current =
      mode === 'Pan' ? p : paint(p, first, first, color, mode, mirror, editable)
    if (mode === 'Fill') {
      commit(current)
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, first, last: first, current, mode, color }
    if (mode !== 'Pan') setDraft(current)
  }
  function move(e: PointerEvent) {
    const d = drag.current
    if (d && d.id !== e.pointerId) return
    if (d?.mode === 'Pan') {
      view.current!.move(e.clientX - d.last.x, e.clientY - d.last.y)
      d.last = { x: e.clientX, y: e.clientY }
      return
    }
    if (!d && isPan) return
    const b = position(e)
    if (b.x !== hover?.x || b.y !== hover?.y)
      setHover(inside(b) ? b : undefined)
    if (!d || !inside(b) || (b.x === d.last.x && b.y === d.last.y)) return
    const shape = d.mode === 'Line' || d.mode === 'Rectangle'
    d.current = paint(
      shape ? p : d.current,
      shape ? d.first : d.last,
      b,
      d.color,
      d.mode,
      mirror,
      editable,
    )
    d.last = b
    setDraft(d.current)
  }
  function end(e: PointerEvent) {
    const d = drag.current
    if (d?.id !== e.pointerId) return
    if (e.type === 'pointerup' && d.mode !== 'Pan') commit(d.current)
    drag.current = null
    setDraft(undefined)
    if (e.pointerType === 'touch') setHover(undefined)
  }
  const isPan = editingSections || space || tool === 'Pan'
  const changeZoom = (d: number) => {
    if (hover) setHover(undefined)
    view.current!.zoomBy(d)
  }
  function wheel(e: WheelEvent) {
    if (e.ctrlKey || !e.deltaY) return
    const pixels = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 100 : 1
    changeZoom((-e.deltaY * pixels) / 10)
  }
  return (
    <main className="workspace">
      <div
        className="stage"
        onPointerDown={start}
        onPointerMove={move}
        onPointerLeave={() => setHover(undefined)}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          cursor: isPan
            ? 'grab'
            : repeating && editable
              ? 'crosshair'
              : undefined,
        }}
        onWheel={wheel}
      >
        <div className="area" ref={area} />
        <canvas className="gpuGrid" ref={gpuCanvas} aria-hidden="true" />
        <canvas className="surface" ref={surface} aria-label="Pattern grid" />
        <div
          className="sheet"
          ref={sheet}
          data-repeat={repeating || !!p.sections}
          style={{ cursor: isPan ? 'grab' : 'crosshair' }}
        >
          {grid && !repeating && (
            <>
              <GridAxis count={columns} />
              <GridAxis count={rows} vertical />
            </>
          )}
          {editingSections && (
            <div
              className={space ? 'sectionLayer panning' : 'sectionLayer'}
              ref={setLayer}
            />
          )}
          {grid &&
            !editingSections &&
            p.sections &&
            bounds.map((r, i) => (
              <div
                key={i}
                className={
                  'sectionBorder ' +
                  p.sections!.axis +
                  (i === section ? ' focused' : '')
                }
                style={{
                  left: (r.x / columns) * 100 + '%',
                  top: (r.y / rows) * 100 + '%',
                  width: (r.w / columns) * 100 + '%',
                  height: (r.h / rows) * 100 + '%',
                }}
              >
                {!repeating && (
                  <button
                    className="sectionTag"
                    title={`Edit section ${i + 1} · ${r.w} × ${r.h}`}
                    aria-label={`Edit section ${i + 1}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      focusSection(i)
                      select('Sections')
                    }}
                  >
                    {i + 1}
                  </button>
                )}
              </div>
            ))}
          {hover && !isPan && (
            <div
              className="cellHover"
              style={{
                left: (hover.x / columns) * 100 + '%',
                top: (hover.y / rows) * 100 + '%',
                width: 100 / columns + '%',
                height: 100 / rows + '%',
              }}
            />
          )}
        </div>
      </div>
      {editingSections && layer && (
        <SectionEditor
          key={[
            section,
            p.w,
            p.h,
            bounds.length,
            bounds[section].w,
            bounds[section].h,
          ].join()}
          pattern={p}
          index={section}
          select={focusSection}
          commit={commit}
          layer={layer}
          wheel={wheel}
          done={() => select('Pencil')}
        />
      )}
      <div className="repeats float" hidden={editingSections}>
        <button
          title="Sections (S)"
          aria-label="Sections"
          onClick={() => select('Sections')}
        >
          <PanelsTopLeft />
          <span>Sections</span>
        </button>
        <i />
        <button title="Resize grid" onClick={resize}>
          <span>Grid</span>{' '}
          <strong>
            {columns} × {rows}
          </strong>
          <ChevronDown />
        </button>
        <i />
        <button
          className="switch"
          role="switch"
          aria-label="Show repeats"
          aria-checked={repeating}
          onClick={() => {
            setHover(undefined)
            setEditable(false)
            setRepeats({ visible: !repeating })
          }}
        >
          Show repeats
          <span />
        </button>
        <div ref={options}>
          <button
            ref={optionsButton}
            title="Repeat options"
            aria-label="Repeat options"
            aria-expanded={optionsOpen}
            aria-controls="repeat-options"
            onClick={() => setOptionsOpen(!optionsOpen)}
          >
            <Settings2 />
          </button>
          <div
            className="repeatMenu float"
            id="repeat-options"
            hidden={!optionsOpen}
          >
            <button
              disabled={!repeating}
              className="switch"
              role="switch"
              aria-label="Edit repeats"
              aria-describedby="repeat-hint"
              aria-checked={editable}
              onClick={() => {
                setHover(undefined)
                setEditable(!editable)
              }}
            >
              Edit repeats
              <span />
            </button>
            <p id="repeat-hint">
              {repeating
                ? 'Edits to any copy update the whole pattern.'
                : 'Turn on Show repeats to edit copies.'}
            </p>
          </div>
        </div>
      </div>
      <div className="toolbar float">
        {tools.map(([name, Icon, key]) => (
          <button
            key={name}
            aria-label={name}
            title={name + ' (' + key + ')'}
            aria-pressed={tool === name}
            onClick={() => select(name)}
          >
            <Icon />
          </button>
        ))}
        <i />
        <button
          aria-label="Mirror horizontally"
          aria-pressed={mirror.horizontal}
          aria-keyshortcuts="M"
          title="Mirror horizontally (M)"
          onClick={() => toggleMirror('horizontal')}
        >
          <CaretsToAxisDashedVertical />
        </button>
        <button
          aria-label="Mirror vertically"
          aria-pressed={mirror.vertical}
          aria-keyshortcuts="Shift+M"
          title="Mirror vertically (Shift + M)"
          onClick={() => toggleMirror('vertical')}
        >
          <CaretsToAxisDashedHorizontal />
        </button>
      </div>
      <div className="zoom float">
        <button ref={zoomOut} title="Zoom out" onClick={() => changeZoom(-25)}>
          <Minus />
        </button>
        <button ref={label} title="Reset zoom" onClick={fit}>
          100%
        </button>
        <button ref={zoomIn} title="Zoom in" onClick={() => changeZoom(25)}>
          <Plus />
        </button>
        <i />
        <button title="Fit to view (0)" onClick={fit}>
          <Maximize />
        </button>
        <button
          title="Toggle grid"
          aria-pressed={grid}
          onClick={() => setGrid(!grid)}
        >
          <Grid2x2 />
        </button>
      </div>
      <button className="help" title="Keyboard shortcuts" onClick={help}>
        <Keyboard />
      </button>
    </main>
  )
}
