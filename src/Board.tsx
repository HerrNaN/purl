import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  useEffect,
  type PointerEvent,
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
  Minus,
  Plus,
  Maximize,
  Grid2x2,
  Keyboard,
  ChevronDown,
} from 'lucide-react'
import { GridSurface } from './GridSurface'
import { paint, wrap, type Pattern, type Point } from './pattern'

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
  pattern: Pattern
  commit: (p: Pattern) => void
  active: number
  pick: (i: number) => void
  tool: string
  select: (s: string) => void
  mirror: boolean
  toggleMirror: () => void
  toggle: () => void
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
  commit,
  active,
  pick,
  tool,
  select,
  mirror,
  toggleMirror,
  toggle,
  resize,
  help,
  onRenderer,
}: Props) {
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
    view.current!.update(draft || p, grid, mirror)
  }, [draft, p, grid, mirror])
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (document.querySelector('dialog')) return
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
  const { w: columns, h: rows } = p
  function position(e: PointerEvent) {
    return view.current!.point(e.clientX, e.clientY)
  }
  const inside = ({ x, y }: Point) =>
    repeating || (x >= 0 && y >= 0 && x < columns && y < rows)
  function start(e: PointerEvent<HTMLDivElement>) {
    if (drag.current) return
    const mode =
      space || e.button === 1 ? 'Pan' : e.button === 2 ? 'Eraser' : tool
    const first = mode === 'Pan' ? { x: e.clientX, y: e.clientY } : position(e)
    if (mode === 'Pan') setHover(undefined)
    if (mode !== 'Pan' && !inside(first)) return
    if (mode === 'Eyedropper') {
      pick(p.cells[wrap(first.y, p.h) * p.w + wrap(first.x, p.w)])
      return
    }
    const color = mode === 'Eraser' ? 0 : active
    const current =
      mode === 'Pan' ? p : paint(p, first, first, color, mode, mirror)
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
  const isPan = space || tool === 'Pan'
  const changeZoom = (d: number) => {
    if (hover) setHover(undefined)
    view.current!.zoomBy(d)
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
        style={{ cursor: isPan ? 'grab' : undefined }}
        onWheel={(e) => {
          if (e.ctrlKey || !e.deltaY) return
          // Trackpads send many small pixel deltas per wheel notch.
          const pixels = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 100 : 1
          changeZoom((-e.deltaY * pixels) / 10)
        }}
      >
        <div className="area" ref={area} />
        <canvas className="gpuGrid" ref={gpuCanvas} aria-hidden="true" />
        <canvas className="surface" ref={surface} aria-label="Pattern grid" />
        <div
          className="sheet"
          ref={sheet}
          data-repeat={repeating}
          style={{ cursor: isPan ? 'grab' : 'crosshair' }}
        >
          {grid && !repeating && (
            <>
              <GridAxis count={columns} />
              <GridAxis count={rows} vertical />
            </>
          )}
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
      <div className="repeats float">
        <button title="Resize grid" onClick={resize}>
          Grid{' '}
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
            toggle()
          }}
        >
          Show repeats
          <span />
        </button>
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
          aria-pressed={mirror}
          title="Mirror horizontally (M)"
          onClick={toggleMirror}
        >
          <CaretsToAxisDashedVertical />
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
