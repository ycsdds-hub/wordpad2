// wordpad2 fork: the chapter paint window, ported from wordpad (editor/paintPopup.ts,
// ui/DrawingChrome.tsx and the drawing part of editor/assetImage.ts). A floating window over
// the editor with □ full screen; the picture is saved a moment after each change and on close.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import {
  canvasPresets,
  canvasSide,
  clampWindow,
  defaultWindow,
  MIN_WINDOW,
  type Box,
} from './paint/paintWindow'
import { FONT_SIZES, LINE_HEIGHT, TEXT_FONT, ZOOMS, rectFrom, type Rect } from './paint/region'
import { PALETTE, PaintSurface, SIZES, TOOLS, type Point } from './paint/surface'
import type { Asset, Layer } from '@wordpad2/manuscript'
import { PictureList } from './PictureList'
import { useManuscriptText } from './strings'

/** how long after the last stroke the picture is written (old wordpad SAVE_DELAY_MS) */
export const PAINT_SAVE_DELAY_MS = 600

/** a picture file to lay on the canvas */
interface Stamp {
  file: string
  load: () => Promise<Blob | null>
}

export interface PaintWindowProps {
  /** the picture to start from; null = a blank canvas of `blank` */
  load: () => Promise<Blob | null>
  blank: { width: number; height: number }
  /** writes the picture; a message when it could not */
  save: (png: Blob, size: { width: number; height: number }) => Promise<string | null>
  onClose: () => void
  /** a picture file laid on top at the start, to move and size, then place (앞 그림 안에 넣기) */
  stamp?: Stamp
  /** the manuscript's pictures, listed at the right to lay on this one */
  pictures: {
    list: () => Promise<Asset[]>
    stamp: (file: string) => Stamp
    /** deletes one; a message when it could not, or when it is in use */
    remove: (a: Asset) => Promise<string | null>
  }
  /** a laid-on picture was placed: the canvas before it, and where it went (to take it apart later) */
  onLayer?: (before: Blob, layer: Layer) => void
}

/** a piece lifted off the canvas (a moved selection), placed by Enter or a click outside it */
interface Piece {
  img: HTMLCanvasElement
  r: Rect
  from: Rect
  /** the picture file it came from (a laid-on picture, not a piece of this canvas) */
  file?: string
}

export function PaintWindow(props: PaintWindowProps) {
  const tx = useManuscriptText()
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const surfaceRef = useRef<PaintSurface | null>(null)
  const [box, setBox] = useState<Box>(() => defaultWindow(window.innerWidth, window.innerHeight))
  const [full, setFull] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [sel, setSel] = useState<Rect | null>(null)
  const [piece, setPiece] = useState<Piece | null>(null)
  const [text, setText] = useState<{ at: Point; value: string } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saving = useRef<Promise<void>>(Promise.resolve())
  const dirty = useRef(false)
  const propsRef = useRef(props)
  propsRef.current = props

  const saveNow = useCallback((): Promise<void> => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    const s = surfaceRef.current
    if (!s || !dirty.current) return saving.current
    dirty.current = false
    saving.current = saving.current.then(async () => {
      const blob = await s.toBlob('image/png')
      if (!blob) return
      const failed = await propsRef.current.save(blob, {
        width: s.canvas.width,
        height: s.canvas.height,
      })
      setMessage(failed)
    })
    return saving.current
  }, [])

  // one surface for the window's life, on its own canvas
  if (!surfaceRef.current && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvasRef.current = canvas
    surfaceRef.current = new PaintSurface(canvas, (drawn) => {
      if (drawn) {
        dirty.current = true
        if (saveTimer.current) clearTimeout(saveTimer.current)
        saveTimer.current = setTimeout(() => void saveNow(), PAINT_SAVE_DELAY_MS)
      }
      redraw()
    })
  }
  const s = surfaceRef.current!
  const canvas = canvasRef.current!

  // load the picture once
  useEffect(() => {
    let live = true
    void (async () => {
      let bitmap: ImageBitmap | null = null
      try {
        const blob = await propsRef.current.load()
        if (blob) bitmap = await createImageBitmap(blob)
      } catch {
        bitmap = null
      }
      if (!live) return
      if (bitmap) s.load(bitmap)
      else {
        s.blank(propsRef.current.blank.width, propsRef.current.blank.height)
        setMessage(tx('paintLoadFailed'))
      }
      const stamp = propsRef.current.stamp
      if (stamp) {
        const laid = await layOn(stamp).catch(() => null)
        if (!live) return
        if (laid) setPiece(laid)
        else setMessage(tx('paintLoadFailed'))
      }
      setLoaded(true)
      redraw()
    })()
    return () => {
      live = false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  /** a picture file as a piece over the middle of the canvas, at most 80% of it (old placeFile) */
  async function layOn(stamp: Stamp): Promise<Piece | null> {
    const blob = await stamp.load()
    if (!blob) return null
    const bitmap = await createImageBitmap(blob)
    const img = Object.assign(document.createElement('canvas'), {
      width: bitmap.width,
      height: bitmap.height,
    })
    img.getContext('2d')?.drawImage(bitmap, 0, 0)
    bitmap.close()
    const fit = Math.min(1, (canvas.width * 0.8) / img.width, (canvas.height * 0.8) / img.height)
    const w = Math.max(1, Math.round(img.width * fit))
    const h = Math.max(1, Math.round(img.height * fit))
    const r = {
      x: Math.round((canvas.width - w) / 2),
      y: Math.round((canvas.height - h) / 2),
      w,
      h,
    }
    return { img, r, from: r, file: stamp.file }
  }

  // the canvas lives in the stage; its shown size follows the zoom
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (stage && canvas.parentElement !== stage) stage.prepend(canvas)
    canvas.className = 'wp-paint-canvas'
    canvas.style.width = `${canvas.width * zoom}px`
    canvas.style.height = `${canvas.height * zoom}px`
  })

  useEffect(() => {
    const onFull = () => setFull(document.fullscreenElement === rootRef.current)
    document.addEventListener('fullscreenchange', onFull)
    const onResize = () => setBox((b) => clampWindow(b, window.innerWidth, window.innerHeight))
    window.addEventListener('resize', onResize)
    rootRef.current?.focus({ preventScroll: true })
    return () => {
      document.removeEventListener('fullscreenchange', onFull)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  const close = async () => {
    if (piece) placePiece()
    if (text) commitText()
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
    await saveNow()
    props.onClose()
  }

  const toggleFull = () => {
    const root = rootRef.current
    if (!root) return
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void root.requestFullscreen().catch(() => {})
  }

  // ── where things are on screen: canvas pixel × k = stage pixel
  const k = zoom
  const place = (r: Rect) => ({ left: r.x * k, top: r.y * k, width: r.w * k, height: r.h * k })

  // ── text
  const commitText = () => {
    if (!text) return
    setText(null)
    s.text(text.value, text.at)
    rootRef.current?.focus({ preventScroll: true })
  }

  // ── moving a lifted piece
  const placePiece = () => {
    if (!piece) return
    setPiece(null)
    // a laid-on picture: the canvas before it is kept, so the merged picture can be taken apart
    const before =
      piece.file && props.onLayer
        ? s.region({ x: 0, y: 0, w: canvas.width, h: canvas.height })
        : null
    s.stamp(piece.img, piece.r.x, piece.r.y, piece.r.w, piece.r.h)
    if (before && piece.file) {
      const layer = { file: piece.file, ...piece.r }
      saving.current = saving.current.then(async () => {
        const blob = await new Promise<Blob | null>((r) => before.toBlob(r, 'image/png'))
        if (blob) propsRef.current.onLayer?.(blob, layer)
      })
    }
  }
  const layPicture = async (a: Asset) => {
    if (piece) placePiece()
    if (text) commitText()
    setSel(null)
    const laid = await layOn(props.pictures.stamp(a.file)).catch(() => null)
    setMessage(laid ? null : tx('paintPictureUnreadable', { name: a.name }))
    if (laid) setPiece(laid)
  }
  /** whether it is gone */
  const removePicture = async (a: Asset): Promise<boolean> => {
    if (piece?.file === a.file) {
      setMessage(tx('paintPictureLaidOn', { name: a.name }))
      return false
    }
    if (!window.confirm(tx('paintPictureRemoveAsk', { name: a.name }))) return false
    await saving.current // hands a picture just placed to onLayer
    const failed = await props.pictures.remove(a)
    setMessage(failed)
    return !failed
  }
  const putBack = () => {
    if (!piece) return
    setPiece(null)
    // a laid-on picture was never on this canvas: it is only left out
    if (!piece.file) s.stamp(piece.img, piece.from.x, piece.from.y, piece.from.w, piece.from.h)
  }
  const liftSelection = (ev: React.PointerEvent) => {
    if (!sel || ev.button !== 0) return
    ev.preventDefault()
    ev.stopPropagation()
    const img = s.region(sel)
    s.clear(sel)
    const lifted: Piece = { img, r: sel, from: sel }
    setSel(null)
    setPiece(lifted)
    dragPiece(ev, lifted, false)
  }
  const dragPiece = (ev: React.PointerEvent, p: Piece, resize: boolean) => {
    ev.preventDefault()
    ev.stopPropagation()
    const startX = ev.clientX
    const startY = ev.clientY
    const start = p.r
    const target = ev.currentTarget as HTMLElement
    target.setPointerCapture(ev.pointerId)
    const move = (m: PointerEvent) => {
      const dx = (m.clientX - startX) / k
      const dy = (m.clientY - startY) / k
      const r = resize
        ? {
            ...start,
            w: Math.max(4, Math.round(start.w + dx)),
            h: Math.max(4, Math.round(start.h + dy)),
          }
        : { ...start, x: Math.round(start.x + dx), y: Math.round(start.y + dy) }
      setPiece((now) => (now ? { ...now, r } : now))
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  // ── the canvas: tools, selection, text
  const canvasDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (ev.button !== 0 || ev.target !== canvas) return
    ev.preventDefault()
    rootRef.current?.focus({ preventScroll: true })
    if (piece) return placePiece()
    if (text) return commitText()
    const at = s.point(ev.clientX, ev.clientY)
    if (s.tool === 'text') return setText({ at, value: '' })
    setSel(null)
    canvas.setPointerCapture(ev.pointerId)
    if (s.tool === 'select') {
      const move = (m: PointerEvent) =>
        setSel(rectFrom(at, s.point(m.clientX, m.clientY), canvas.width, canvas.height))
      const up = () => {
        canvas.removeEventListener('pointermove', move)
        canvas.removeEventListener('pointerup', up)
        canvas.removeEventListener('pointercancel', up)
      }
      canvas.addEventListener('pointermove', move)
      canvas.addEventListener('pointerup', up)
      canvas.addEventListener('pointercancel', up)
      return
    }
    s.down(at)
    const move = (m: PointerEvent) => s.move(s.point(m.clientX, m.clientY))
    const up = () => {
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      s.up()
    }
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up)
    canvas.addEventListener('pointercancel', up)
  }

  const onSelection = async (action: 'cut' | 'copy' | 'clear' | 'crop') => {
    const r = sel
    if (!r) return
    if (action === 'clear') {
      s.clear(r)
      return setSel(null)
    }
    if (action === 'crop') {
      s.crop(r)
      return setSel(null)
    }
    try {
      const blob = await new Promise<Blob | null>((res) => s.region(r).toBlob(res, 'image/png'))
      if (!blob) throw new Error('PNG')
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    } catch (err) {
      return setMessage(
        tx('paintClipFailed', { error: err instanceof Error ? err.message : String(err) }),
      )
    }
    if (action === 'cut') {
      s.clear(r)
      setSel(null)
    }
    setMessage(tx(action === 'cut' ? 'paintCutDone' : 'paintCopied'))
  }

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement
    if (
      t instanceof HTMLInputElement ||
      t instanceof HTMLSelectElement ||
      t instanceof HTMLTextAreaElement
    )
      return
    const ctrl = e.ctrlKey || e.metaKey
    const key = e.key.toLowerCase()
    let done = true
    if (ctrl && key === 'z' && !e.shiftKey) s.undo()
    else if (ctrl && (key === 'y' || (key === 'z' && e.shiftKey))) s.redo()
    else if (ctrl && key === 'c' && sel) void onSelection('copy')
    else if (ctrl && key === 'x' && sel) void onSelection('cut')
    else if (e.key === 'Delete' && sel) void onSelection('clear')
    else if (e.key === 'Enter' && piece) placePiece()
    else if (e.key === 'Escape') {
      if (piece) putBack()
      else if (sel) setSel(null)
      else if (!document.fullscreenElement) void close()
      else done = false // the browser leaves full screen itself
    } else done = false
    if (done) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  // ── window moving and sizing (not in full screen)
  const dragWindow = (ev: React.PointerEvent, resize: boolean) => {
    if (full || ev.button !== 0) return
    if ((ev.target as HTMLElement).closest('button') && !resize) return
    ev.preventDefault()
    const startX = ev.clientX
    const startY = ev.clientY
    const start = box
    const target = ev.currentTarget as HTMLElement
    target.setPointerCapture(ev.pointerId)
    const move = (m: PointerEvent) => {
      const dx = m.clientX - startX
      const dy = m.clientY - startY
      const next = resize
        ? {
            ...start,
            w: Math.max(MIN_WINDOW.w, start.w + dx),
            h: Math.max(MIN_WINDOW.h, start.h + dy),
          }
        : { ...start, x: start.x + dx, y: start.y + dy }
      setBox(clampWindow(next, window.innerWidth, window.innerHeight))
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  const presets = canvasPresets(window.screen.width, window.screen.height)

  return (
    <div
      ref={rootRef}
      className={full ? 'wp-paint wp-paint-full' : 'wp-paint'}
      role="dialog"
      aria-label={tx('paintTitle')}
      tabIndex={-1}
      style={full ? undefined : { left: box.x, top: box.y, width: box.w, height: box.h }}
      onKeyDown={onKey}
    >
      <div className="wp-paint-head" onPointerDown={(e) => dragWindow(e, false)}>
        <span className="wp-paint-title">{tx('paintTitle')}</span>
        {message ? (
          <span className="wp-paint-message" role="status">
            {message}
          </span>
        ) : null}
        <span className="wp-paint-spacer" />
        <button
          type="button"
          className="wp-paint-head-btn"
          title={tx(full ? 'paintExitFullScreen' : 'paintFullScreen')}
          aria-label={tx(full ? 'paintExitFullScreen' : 'paintFullScreen')}
          onClick={toggleFull}
        >
          {full ? '❐' : '□'}
        </button>
        <button
          type="button"
          className="wp-paint-head-btn wp-paint-done"
          onClick={() => void close()}
        >
          {tx('paintDone')}
        </button>
      </div>
      <div className="wp-paint-tools" role="toolbar" aria-label={tx('paintTools')}>
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            title={t.title}
            aria-label={t.title}
            aria-pressed={s.tool === t.id}
            onClick={() => {
              setSel(null)
              s.set({ tool: t.id })
            }}
          >
            {t.label}
          </button>
        ))}
        <select
          aria-label={tx('paintSize')}
          title={tx('paintSize')}
          value={s.size}
          onChange={(e) => s.set({ size: Number(e.target.value) })}
        >
          {SIZES.map((n) => (
            <option key={n} value={n}>
              {n}px
            </option>
          ))}
        </select>
        {s.tool === 'text' ? (
          <select
            aria-label={tx('paintFontSize')}
            title={tx('paintFontSize')}
            value={s.fontSize}
            onChange={(e) => s.set({ fontSize: Number(e.target.value) })}
          >
            {FONT_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        ) : null}
        <span className="wp-paint-colors" role="group" aria-label={tx('paintColors')}>
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              className="wp-paint-swatch"
              style={{ background: c }}
              aria-label={c}
              aria-pressed={s.color === c}
              title={c}
              onClick={() => s.set({ color: c })}
            />
          ))}
          <input
            type="color"
            aria-label={tx('paintColor')}
            title={tx('paintColor')}
            value={s.color}
            onChange={(e) => s.set({ color: e.target.value })}
          />
        </span>
        <button
          type="button"
          title={`${tx('paintUndo')} (Ctrl+Z)`}
          aria-label={tx('paintUndo')}
          disabled={!s.canUndo}
          onClick={() => s.undo()}
        >
          ↶
        </button>
        <button
          type="button"
          title={`${tx('paintRedo')} (Ctrl+Y)`}
          aria-label={tx('paintRedo')}
          disabled={!s.canRedo}
          onClick={() => s.redo()}
        >
          ↷
        </button>
        <select
          aria-label={tx('paintZoom')}
          title={tx('paintZoom')}
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
        >
          {ZOOMS.map((z) => (
            <option key={z} value={z}>
              {z * 100}%
            </option>
          ))}
        </select>
        {loaded ? (
          <CanvasSize
            w={canvas.width}
            h={canvas.height}
            presets={presets}
            labels={{
              pick: tx('paintSizePick'),
              size: tx('paintCanvasSize'),
              w: tx('paintCanvasW'),
              h: tx('paintCanvasH'),
            }}
            onSize={(w, h) => {
              setSel(null)
              s.resize(w, h)
            }}
          />
        ) : null}
        {sel ? (
          <>
            <button type="button" onClick={() => void onSelection('cut')}>
              {tx('paintCut')}
            </button>
            <button type="button" onClick={() => void onSelection('copy')}>
              {tx('paintCopy')}
            </button>
            <button type="button" onClick={() => void onSelection('clear')}>
              {tx('paintClear')}
            </button>
            <button type="button" onClick={() => void onSelection('crop')}>
              {tx('paintCrop')}
            </button>
          </>
        ) : null}
        {piece ? (
          <>
            <button type="button" className="wp-paint-primary" onClick={placePiece}>
              {tx('paintPlace')}
            </button>
            <button type="button" onClick={putBack}>
              {tx(piece.file ? 'paintLeaveOut' : 'paintPutBack')}
            </button>
          </>
        ) : null}
      </div>
      <div className="wp-paint-main">
        <div className="wp-paint-body">
          <div ref={stageRef} className="wp-paint-stage" onPointerDown={canvasDown}>
            {sel ? (
              <div
                className="wp-paint-select"
                aria-label={tx('paintSelection')}
                style={place(sel)}
                onPointerDown={liftSelection}
              />
            ) : null}
            {piece ? (
              <div
                className="wp-paint-piece"
                aria-label={tx('paintPiece')}
                style={place(piece.r)}
                onPointerDown={(e) => dragPiece(e, piece, false)}
              >
                <PieceImage img={piece.img} />
                <div
                  className="wp-paint-piece-grip"
                  onPointerDown={(e) => dragPiece(e, piece, true)}
                />
              </div>
            ) : null}
            {text ? (
              <textarea
                className="wp-paint-text"
                aria-label={tx('paintTextBox')}
                autoFocus
                rows={1}
                wrap="off"
                spellCheck={false}
                value={text.value}
                style={{
                  left: text.at.x * k,
                  top: text.at.y * k,
                  font: `${s.fontSize * k}px ${TEXT_FONT}`,
                  lineHeight: String(LINE_HEIGHT),
                  color: s.color,
                  width: Math.max(
                    s.fontSize * k,
                    (Math.max(1, ...text.value.split('\n').map((l) => l.length)) + 1) *
                      s.fontSize *
                      k,
                  ),
                  height:
                    Math.max(1, text.value.split('\n').length) * s.fontSize * k * LINE_HEIGHT + 4,
                }}
                onChange={(e) => setText({ ...text, value: e.target.value })}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return // 한글 조합 중 Enter는 조합 끝내기
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    e.stopPropagation()
                    setText(null)
                    rootRef.current?.focus({ preventScroll: true })
                  } else if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    e.stopPropagation()
                    commitText()
                  }
                }}
              />
            ) : null}
          </div>
        </div>
        {loaded ? (
          <PictureList list={props.pictures.list} onPlace={layPicture} onRemove={removePicture} />
        ) : null}
      </div>
      {full ? null : <div className="wp-paint-grip" onPointerDown={(e) => dragWindow(e, true)} />}
    </div>
  )
}

/** a lifted piece shown as it is (its own small canvas, stretched to the piece) */
function PieceImage({ img }: { img: HTMLCanvasElement }) {
  const ref = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    const host = ref.current
    if (!host) return
    img.className = 'wp-paint-piece-img'
    host.replaceChildren(img)
  }, [img])
  return <div ref={ref} className="wp-paint-piece-host" />
}

function CanvasSize(p: {
  w: number
  h: number
  presets: ReturnType<typeof canvasPresets>
  labels: { pick: string; size: string; w: string; h: string }
  onSize: (w: number, h: number) => void
}) {
  const [w, setW] = useState(String(p.w))
  const [h, setH] = useState(String(p.h))
  useEffect(() => {
    setW(String(p.w))
    setH(String(p.h))
  }, [p.w, p.h])
  const apply = () => {
    const W = canvasSide(w) ?? p.w
    const H = canvasSide(h) ?? p.h
    setW(String(W))
    setH(String(H))
    if (W !== p.w || H !== p.h) p.onSize(W, H)
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      apply()
    }
  }
  return (
    <span className="wp-paint-size">
      <select
        aria-label={p.labels.size}
        title={p.labels.size}
        value=""
        onChange={(e) => {
          const pick = p.presets[Number(e.target.value)]
          if (pick) p.onSize(pick.w, pick.h)
        }}
      >
        <option value="" disabled>
          {p.labels.pick}
        </option>
        {p.presets.map((x, i) => (
          <option key={x.label} value={i}>
            {x.label}
          </option>
        ))}
      </select>
      <input
        type="number"
        aria-label={p.labels.w}
        title={p.labels.w}
        min={16}
        max={4000}
        value={w}
        onChange={(e) => setW(e.target.value)}
        onBlur={apply}
        onKeyDown={onKey}
      />
      ×
      <input
        type="number"
        aria-label={p.labels.h}
        title={p.labels.h}
        min={16}
        max={4000}
        value={h}
        onChange={(e) => setH(e.target.value)}
        onBlur={apply}
        onKeyDown={onKey}
      />
    </span>
  )
}
