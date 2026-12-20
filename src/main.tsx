import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Pencil,
  CloudCheck,
  Undo2,
  Redo2,
  FolderOpen,
  Download,
  Plus,
  Check,
  Ellipsis,
  Expand,
  X,
  Copy,
  Trash2,
  Palette,
  Grid3x3,
  Image,
} from 'lucide-react'
import { alignSavedRows, parts, eachCell, withColors } from './sections'
import { symbol } from './symbols'
import { SectionPicker } from './SectionsPanel'
import Board, { tools } from './Board'
import {
  blank,
  noMirroring,
  patternId,
  sample,
  resized,
  type Mirroring,
  type Pattern,
  type Yarn,
} from './pattern'
import { canvas, chart, fabric, fabrics, type Fabric } from './render'
import yarn from './yarn.svg?inline'
import './style.css'

const key = 'purl.library.v1'
function load(): Pattern[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null')
    if (saved?.length) return saved.map(alignSavedRows)
  } catch {}
  return [sample()]
}

function Preview({
  p,
  mode,
  size,
}: {
  p: Pattern
  mode: Fabric
  size?: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => fabric(ref.current!, p, mode, size), [p, mode, size])
  return <canvas aria-label={mode + ' preview'} ref={ref} />
}
function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current!.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialogBody">
        <div className="row">
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function App() {
  const [library, setLibrary] = useState(load)
  const p = library[0]
  const [saved, setSaved] = useState(true)
  const [past, setPast] = useState<Pattern[]>([])
  const [future, setFuture] = useState<Pattern[]>([])
  const [active, setActive] = useState(1)
  const [mode, setMode] = useState<Fabric>('Knit')
  const [renderer, setRenderer] = useState('')
  const [tool, setTool] = useState('Pencil')
  const [mirror, setMirror] = useState(noMirroring)
  const [modal, open] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [editing, setEditing] = useState(-1)
  const [color, setColor] = useState<Yarn>({ name: '', hex: '#9588be' })
  const [width, setWidth] = useState(0),
    [height, setHeight] = useState(0)
  const [name, setName] = useState('')
  const [sectionIndex, focusSection] = useState(0)
  const symbols = !!p.showSymbols
  function setSymbols(visible: boolean) {
    update({ ...p, showSymbols: visible })
  }
  const [mark, setMark] = useState('')
  const bands = parts(p)
  const section = Math.min(sectionIndex, bands.length - 1)
  const palette = bands[section].colors
  const counts = palette.map(() => 0)
  eachCell(p, (i, s) => {
    if (s === section) counts[p.cells[i]]++
  })
  const duplicate = palette.some(
    (_, i) => i !== editing && symbol(p, i) === mark.trim(),
  )
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(library))
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }, [library])
  const close = () => open('')
  function update(next: Pattern) {
    setLibrary([next, ...library.slice(1)])
    setActive((a) => Math.min(a, next.colors.length - 1))
  }
  function commit(next: Pattern) {
    if (next === p || JSON.stringify(next) === JSON.stringify(p)) return
    setPast([...past.slice(-99), p])
    setFuture([])
    update(next)
  }
  function undo() {
    if (!past.length) return
    update({
      ...past[past.length - 1],
      repeats: p.repeats,
      showSymbols: p.showSymbols,
    })
    setPast(past.slice(0, -1))
    setFuture([...future, p])
  }
  function redo() {
    if (!future.length) return
    update({
      ...future[future.length - 1],
      repeats: p.repeats,
      showSymbols: p.showSymbols,
    })
    setFuture(future.slice(0, -1))
    setPast([...past, p])
  }
  function toggleMirror(axis: keyof Mirroring) {
    setMirror((current) => ({ ...current, [axis]: !current[axis] }))
  }
  function switchTo(next: Pattern, all = library) {
    setLibrary([next, ...all.filter((item) => item.id !== next.id)])
    focusSection(0)
    setActive(1)
    setPast([])
    setFuture([])
    setTool('Pencil')
    setMirror(noMirroring)
    close()
    setDrawer(false)
  }
  function pick(i: number) {
    setActive(i)
    if (['Eraser', 'Eyedropper', 'Pan'].includes(tool)) setTool('Pencil')
    setDrawer(false)
  }
  function dimensions(create: boolean) {
    setWidth(create ? 32 : p.w)
    setHeight(create ? 32 : p.h)
    setName(create ? 'Untitled pattern' : p.title)
    open(create ? 'New pattern' : 'Resize grid')
  }
  function edit(i: number) {
    setEditing(i)
    let next = i < 0 ? p.colors.length : i
    while (i < 0 && palette.some((_, j) => symbol(p, j) === symbol(p, next)))
      next++
    setMark(symbol(p, next))
    setColor(palette[i] || { name: '', hex: '#9588be' })
    open(
      symbols
        ? i < 0
          ? 'Add symbol'
          : 'Map symbol'
        : i < 0
          ? 'Add yarn'
          : 'Edit yarn',
    )
  }
  function download(asChart: boolean) {
    const c = asChart ? chart(p, symbols) : canvas(1, 1)
    if (!asChart) fabric(c, p, mode)
    const a = document.createElement('a')
    a.download = p.title + ' - ' + (asChart ? 'chart' : mode) + '.png'
    a.href = c.toDataURL()
    a.click()
    close()
  }
  useEffect(() => {
    function keydown(e: KeyboardEvent) {
      if (modal || e.target instanceof HTMLInputElement) return
      const k = e.key.toLowerCase()
      if (e.metaKey || e.ctrlKey) {
        if (k === 'z' || k === 'y') {
          e.preventDefault()
          if (e.shiftKey || k === 'y') redo()
          else undo()
        }
        return
      }
      if (k === 'escape') {
        if (!drawer && tool === 'Sections') setTool('Pencil')
        setDrawer(false)
      }
      if (k === 's') setTool('Sections')
      if (k === 'm') toggleMirror(e.shiftKey ? 'vertical' : 'horizontal')
      if (k === '?') open('Keyboard shortcuts')
      const match = tools.find((t) => t[2].toLowerCase() === k)
      if (match) setTool(match[0])
      if (Number(k) > 0 && p.colors[Number(k) - 1]) pick(Number(k) - 1)
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  })
  const tabs = (
    <div className="tabs">
      {fabrics.map((m) => (
        <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
          {m}
        </button>
      ))}
    </div>
  )
  return (
    <>
      <header>
        <div className="brand">
          <img src={yarn} alt="" />
          Purl
        </div>
        <i />
        <button
          className="title"
          title="Rename pattern"
          onClick={() => {
            setName(p.title)
            open('Rename pattern')
          }}
        >
          <span>{p.title}</span>
          <Pencil />
        </button>
        <div className="saved">
          {saved ? (
            <>
              <CloudCheck />
              Saved
            </>
          ) : (
            'Not saved'
          )}
        </div>
        <div className="spacer" />
        <button title="Undo" disabled={!past.length} onClick={undo}>
          <Undo2 />
        </button>
        <button title="Redo" disabled={!future.length} onClick={redo}>
          <Redo2 />
        </button>
        <i />
        <button
          className="library"
          title="My patterns"
          onClick={() => open('My patterns')}
        >
          <FolderOpen />
          <span>My patterns</span>
        </button>
        <button
          className="primary export"
          title="Export"
          onClick={() => open('Export pattern')}
        >
          <Download />
          <span>Export</span>
        </button>
        <button
          className="mobile"
          title="Yarn palette"
          onClick={() => setDrawer(!drawer)}
        >
          <Palette />
          <span
            className="activeDot"
            style={{ background: palette[active].hex }}
          />
        </button>
      </header>
      <div className="layout">
        <Board
          key={p.id}
          pattern={p}
          symbols={symbols}
          section={section}
          focusSection={focusSection}
          onRenderer={setRenderer}
          commit={commit}
          active={active}
          pick={pick}
          tool={tool}
          select={setTool}
          mirror={mirror}
          toggleMirror={toggleMirror}
          setRepeats={(repeats) => update({ ...p, repeats })}
          resize={() => (p.sections ? setTool('Sections') : dimensions(false))}
          help={() => open('Keyboard shortcuts')}
        />
        {drawer && <div className="cover" onClick={() => setDrawer(false)} />}
        <aside className={drawer ? 'show' : ''}>
          <section className="palette">
            <div className="viewOptions">
              <div className="tabs">
                <button
                  aria-pressed={!symbols}
                  onClick={() => setSymbols(false)}
                >
                  Colors
                </button>
                <button aria-pressed={symbols} onClick={() => setSymbols(true)}>
                  Symbols
                </button>
              </div>
            </div>
            {p.sections && (
              <SectionPicker
                pattern={p}
                index={section}
                select={focusSection}
              />
            )}
            <div className="row">
              <h2>{symbols ? 'Symbol colors' : 'Yarn palette'}</h2>
              <button
                title={symbols ? 'Add symbol' : 'Add yarn'}
                onClick={() => edit(-1)}
              >
                <Plus />
              </button>
            </div>
            {palette.map(({ hex, name }, i) => (
              <div
                className={'color ' + (i === active ? 'selected' : '')}
                key={i}
              >
                <button onClick={() => pick(i)} aria-pressed={active === i}>
                  {symbols && <span className="glyph">{symbol(p, i)}</span>}
                  <span className="swatch" style={{ backgroundColor: hex }}>
                    {i === active && (
                      <Check
                        style={{
                          color:
                            parseInt(hex.slice(1, 3), 16) * 0.3 +
                              parseInt(hex.slice(3, 5), 16) * 0.6 +
                              parseInt(hex.slice(5), 16) * 0.1 >
                            165
                              ? '#423e35'
                              : 'white',
                        }}
                      />
                    )}
                  </span>
                  <span className="colorName">{name}</span>
                  <small>
                    {counts[i]} {counts[i] === 1 ? 'st' : 'sts'}
                  </small>
                </button>
                <button
                  title={symbols ? 'Map ' + symbol(p, i) : 'Edit ' + name}
                  onClick={() => edit(i)}
                >
                  {symbols ? <Pencil /> : <Ellipsis />}
                </button>
              </div>
            ))}
          </section>
          <section className="preview">
            <div className="row">
              <h2>Fabric preview</h2>
              <button
                title="Expand preview"
                onClick={() => open('Fabric preview')}
              >
                <Expand />
              </button>
            </div>
            <button
              className="thumbnail"
              title="View fabric"
              onClick={() => open('Fabric preview')}
            >
              <Preview p={p} mode={mode} size={1024} />
            </button>
            {tabs}
          </section>
        </aside>
      </div>
      {modal && (
        <Modal title={modal} close={close}>
          {modal === 'My patterns' && (
            <>
              <button className="primary wide" onClick={() => dimensions(true)}>
                <Plus />
                New pattern
              </button>
              {library.map((item) => (
                <div key={item.id} className="project">
                  <button onClick={() => switchTo(item)}>
                    <Preview p={item} mode={mode} size={160} />
                    <span>
                      {item.title}
                      <small>
                        {item.w} × {item.h}
                      </small>
                    </span>
                  </button>
                  <button
                    title="Duplicate"
                    onClick={() =>
                      switchTo({
                        ...item,
                        id: patternId(),
                        title: item.title + ' copy',
                      })
                    }
                  >
                    <Copy />
                  </button>
                  <button
                    title="Delete"
                    onClick={() => {
                      if (confirm('Delete “' + item.title + '”?')) {
                        const rest = library.filter((v) => v !== item)
                        if (item === p)
                          switchTo(
                            rest[0] || blank('Untitled pattern', 32, 32),
                            rest,
                          )
                        else setLibrary(rest)
                      }
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
              <p>Patterns are saved in this browser.</p>
            </>
          )}
          {['New pattern', 'Resize grid', 'Rename pattern'].includes(modal) && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (modal === 'New pattern')
                  switchTo(blank(name.trim(), width, height))
                else
                  commit(
                    modal === 'Rename pattern'
                      ? { ...p, title: name.trim() }
                      : resized(p, width, height),
                  )
                close()
              }}
            >
              {modal !== 'Resize grid' && (
                <label>
                  Pattern name
                  <input
                    autoFocus
                    required
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              )}
              {modal !== 'Rename pattern' && (
                <div className="pair">
                  <label>
                    Stitches
                    <input
                      required
                      type="number"
                      min={1}
                      max={120}
                      value={width || ''}
                      onChange={(e) => setWidth(+e.target.value)}
                    />
                  </label>
                  <label>
                    Rows
                    <input
                      required
                      type="number"
                      min={1}
                      max={120}
                      value={height || ''}
                      onChange={(e) => setHeight(+e.target.value)}
                    />
                  </label>
                </div>
              )}
              {modal === 'Resize grid' && (
                <p>
                  These dimensions define one repeat. Use Show repeats to tile
                  the grid across the workspace.
                </p>
              )}
              {modal === 'Resize grid' && (width < p.w || height < p.h) && (
                <p>Reducing the grid crops the pattern around its center.</p>
              )}
              <button className="primary wide" disabled={!name.trim()}>
                {modal === 'New pattern' ? 'Create pattern' : 'Save changes'}
              </button>
            </form>
          )}
          {['Add yarn', 'Edit yarn', 'Add symbol', 'Map symbol'].includes(
            modal,
          ) && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const index = editing < 0 ? palette.length : editing
                const updated = withColors(
                  p,
                  bands.map((band, i) => {
                    if (editing >= 0 && i !== section) return band.colors
                    const colors = band.colors.slice()
                    colors[index] = { ...color, name: color.name.trim() }
                    return colors
                  }),
                )
                updated.symbols = palette.map((_, j) => symbol(p, j))
                updated.symbols[index] = mark.trim()
                commit(updated)
                pick(index)
                close()
              }}
            >
              {symbols && (
                <>
                  <label>
                    Symbol
                    <input
                      value={mark}
                      maxLength={3}
                      onChange={(e) => setMark(e.target.value)}
                    />
                  </label>
                  {duplicate && <p>This symbol is already in use.</p>}
                  {p.sections && (
                    <p>
                      {editing < 0
                        ? 'New symbols start with this color in all sections.'
                        : 'Symbol changes apply everywhere. Color changes apply to section ' +
                          (section + 1) +
                          '.'}
                    </p>
                  )}
                </>
              )}
              {editing >= 0 && (
                <div className="colorChoices">
                  {Array.from(
                    new Map(
                      bands.flatMap((b) =>
                        b.colors.map((c) => [c.hex, c] as const),
                      ),
                    ).values(),
                  ).map((yarn) => (
                    <button
                      type="button"
                      key={yarn.hex}
                      title={'Use ' + yarn.name}
                      onClick={() => setColor(yarn)}
                      aria-pressed={color.hex === yarn.hex}
                    >
                      <span
                        className="swatch"
                        style={{ backgroundColor: yarn.hex }}
                      />
                    </button>
                  ))}
                </div>
              )}
              <label>
                Yarn name
                <input
                  required
                  autoFocus
                  value={color.name}
                  maxLength={32}
                  placeholder="Lavender"
                  onChange={(e) => setColor({ ...color, name: e.target.value })}
                />
              </label>
              <div className="pair">
                <input
                  aria-label="Choose color"
                  type="color"
                  value={
                    /^#[0-9a-f]{6}$/i.test(color.hex) ? color.hex : '#ffffff'
                  }
                  onChange={(e) => setColor({ ...color, hex: e.target.value })}
                />
                <input
                  aria-label="Hex color"
                  required
                  pattern="#[a-fA-F0-9]{6}"
                  value={color.hex}
                  onChange={(e) => setColor({ ...color, hex: e.target.value })}
                />
              </div>
              {editing === 0 && (
                <p>This yarn is the background and eraser color.</p>
              )}
              <button
                className="primary wide"
                disabled={!color.name.trim() || !mark.trim() || duplicate}
              >
                {editing < 0 ? modal : 'Save changes'}
              </button>
              {editing > 0 && p.colors.length > 2 && (
                <button
                  className="wide"
                  type="button"
                  onClick={() => {
                    if (
                      (p.sections || counts[editing]) &&
                      !confirm(
                        'Remove this symbol from every section and replace its stitches with the background?',
                      )
                    )
                      return
                    commit({
                      ...withColors(
                        p,
                        bands.map((b) =>
                          b.colors.filter((_, i) => i !== editing),
                        ),
                      ),
                      symbols: palette
                        .map((_, i) => symbol(p, i))
                        .filter((_, i) => i !== editing),
                      cells: p.cells.map((i) =>
                        i === editing ? 0 : i > editing ? i - 1 : i,
                      ),
                    })
                    setActive(
                      active === editing
                        ? 1
                        : active > editing
                          ? active - 1
                          : active,
                    )
                    close()
                  }}
                >
                  {symbols ? 'Remove symbol' : 'Remove yarn'}
                </button>
              )}
            </form>
          )}
          {modal === 'Export pattern' && (
            <>
              {p.repeats?.visible && (
                <p>
                  The chart contains one {p.w} × {p.h} grid. The fabric preview
                  shows a 3 × 3 sample.
                </p>
              )}
              <button className="wide primary" onClick={() => download(true)}>
                <Grid3x3 />
                {symbols ? 'Symbol chart with key' : 'Chart with yarn key'} ·
                PNG
              </button>
              <button className="wide outline" onClick={() => download(false)}>
                <Image />
                {mode} preview · PNG
              </button>
            </>
          )}
          {modal === 'Fabric preview' && (
            <div className="large">
              <Preview p={p} mode={mode} />
              {tabs}
            </div>
          )}
          {modal === 'Keyboard shortcuts' &&
            [
              ...tools.map(([name, , k]) => [name, k]),
              ['Sections', 'S'],
              ['Mirror horizontally', 'M'],
              ['Mirror vertically', 'Shift + M'],
              ['Fit to view', '0'],
              ['Select yarn', '1 – 9'],
              ['Undo', 'Ctrl / ⌘ Z'],
              ['Redo', 'Ctrl / ⌘ Shift Z'],
            ].map(([label, k]) => (
              <div key={label} className="shortcut">
                {label}
                <b>{k}</b>
              </div>
            ))}
          {modal === 'Keyboard shortcuts' && <p>Grid renderer · {renderer}</p>}
        </Modal>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
