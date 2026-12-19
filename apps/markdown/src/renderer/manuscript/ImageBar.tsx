// wordpad2 fork: the bar over a selected chapter picture: width, wrap, and a corner handle to drag
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import {
  MIN_IMAGE_WIDTH,
  MAX_IMAGE_WIDTH,
  WRAPS,
  parseImageAlt,
  type ImageWrap,
} from '@wordpad2/manuscript'
import { imageAt, setImageLayout } from './imageTools'
import type { PaintTarget } from './ManuscriptPaint'
import { imageBefore, layersOf, separateTr, takeOutForInto } from './pasteImages'
import { useManuscriptText, type ManuscriptStringKey } from './strings'

interface Picked {
  pos: number
  alt: string
  rect: DOMRect
}

/** the picture the selection is on, with where it is drawn */
function pickedImage(editor: Editor): Picked | null {
  const sel = editor.state.selection
  if (!(sel instanceof NodeSelection) || sel.node.type.name !== 'image') return null
  const found = imageAt(editor.state, sel.from)
  const dom = editor.view.nodeDOM(sel.from)
  const img =
    dom instanceof HTMLImageElement ? dom : (dom as HTMLElement | null)?.querySelector?.('img')
  if (!found || !img) return null
  return { pos: sel.from, alt: found.alt, rect: img.getBoundingClientRect() }
}

export function ImageBar(props: {
  editor: Editor | null
  enabled: boolean
  /** open the paint window on this picture */
  onPaint?: (pos: number, src: string) => void
  /** open the paint window on the picture before, with this one laid on top */
  onPaintInto?: (target: PaintTarget) => void
}) {
  const { editor, enabled } = props
  const tx = useManuscriptText()
  const [picked, setPicked] = useState<Picked | null>(null)
  const [widthText, setWidthText] = useState('')
  const barRef = useRef<HTMLDivElement | null>(null)
  const [barWidth, setBarWidth] = useState(0)
  const dragRef = useRef<{ startX: number; startWidth: number; img: HTMLImageElement } | null>(null)

  useEffect(() => {
    if (!editor || !enabled) {
      setPicked(null)
      return
    }
    const refresh = () => {
      if (dragRef.current) return
      setPicked(pickedImage(editor))
    }
    refresh()
    editor.on('selectionUpdate', refresh)
    editor.on('update', refresh)
    window.addEventListener('scroll', refresh, true)
    window.addEventListener('resize', refresh)
    return () => {
      editor.off('selectionUpdate', refresh)
      editor.off('update', refresh)
      window.removeEventListener('scroll', refresh, true)
      window.removeEventListener('resize', refresh)
    }
  }, [editor, enabled])

  const parsed = picked ? parseImageAlt(picked.alt) : null
  const pickedNode = picked && editor ? editor.state.doc.nodeAt(picked.pos) : null
  const pickedLayers = pickedNode?.type.name === 'image' ? layersOf(pickedNode) : null
  useLayoutEffect(() => {
    setWidthText(
      parsed?.width ? String(parsed.width) : picked ? String(Math.round(picked.rect.width)) : '',
    )
  }, [picked?.alt, picked?.pos]) // eslint-disable-line react-hooks/exhaustive-deps

  // the bar's own width, so it can be kept inside the window
  useLayoutEffect(() => {
    if (barRef.current) setBarWidth(barRef.current.offsetWidth)
  }, [picked?.pos, picked?.alt])

  if (!editor || !picked || !parsed) return null

  const apply = (change: { width?: number | null; wrap?: ImageWrap }) => {
    setImageLayout(editor, picked.pos, change)
    // keep the picture selected so the bar stays
    const { state } = editor
    if (state.doc.nodeAt(picked.pos)?.type.name === 'image') {
      editor.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, picked.pos)))
    }
  }
  const commitWidth = () => {
    const n = Number(widthText)
    if (Number.isFinite(n) && n > 0) apply({ width: n })
  }

  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const dom = editor.view.nodeDOM(picked.pos)
    const img =
      dom instanceof HTMLImageElement ? dom : (dom as HTMLElement | null)?.querySelector?.('img')
    if (!img) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    dragRef.current = { startX: e.clientX, startWidth: img.getBoundingClientRect().width, img }
  }
  const dragWidth = (clientX: number): number | null => {
    const drag = dragRef.current
    if (!drag) return null
    const w = drag.startWidth + (clientX - drag.startX)
    return Math.min(MAX_IMAGE_WIDTH, Math.max(MIN_IMAGE_WIDTH, Math.round(w)))
  }
  const onHandleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const w = dragWidth(e.clientX)
    if (w === null) return
    dragRef.current!.img.style.width = `${w}px`
    setWidthText(String(w))
  }
  const onHandleUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const w = dragWidth(e.clientX)
    dragRef.current = null
    if (w !== null) apply({ width: w })
  }

  // the bar sits above the picture (below it when the picture is at the top of the window)
  const top = picked.rect.top > 48 ? picked.rect.top - 40 : picked.rect.bottom + 6
  const left = Math.max(4, Math.min(picked.rect.left, window.innerWidth - barWidth - 8))
  const keep = (e: React.MouseEvent) => {
    // buttons and the list do not take the selection from the picture
    if (!(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLSelectElement))
      e.preventDefault()
  }

  return (
    <>
      <div
        ref={barRef}
        className="wp-img-bar"
        role="toolbar"
        aria-label={tx('manuscriptImageBar')}
        style={{ top, left }}
        onMouseDown={keep}
      >
        <label className="wp-img-bar-field">
          <span>{tx('manuscriptImageWidth')}</span>
          <input
            type="text"
            inputMode="numeric"
            aria-label={tx('manuscriptImageWidth')}
            value={widthText}
            onChange={(e) => setWidthText(e.target.value.replace(/[^\d]/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitWidth()
              }
            }}
            onBlur={commitWidth}
          />
        </label>
        <button type="button" className="wp-img-bar-btn" onClick={() => apply({ width: null })}>
          {tx('manuscriptImageOwnSize')}
        </button>
        {props.onPaint ? (
          <button
            type="button"
            className="wp-img-bar-btn"
            onClick={() => {
              const src = imageAt(editor.state, picked.pos)?.src
              if (src) props.onPaint!(picked.pos, src)
            }}
          >
            ✎ {tx('manuscriptImagePaint')}
          </button>
        ) : null}
        {props.onPaintInto && imageBefore(editor.state.doc, picked.pos) ? (
          <button
            type="button"
            className="wp-img-bar-btn"
            title={tx('pasteIntoHint')}
            onClick={() => {
              const src = imageAt(editor.state, picked.pos)?.src
              const prev = src ? takeOutForInto(editor, src) : null
              if (src && prev) props.onPaintInto!({ src: prev.src, pos: prev.pos, stamp: src })
            }}
          >
            ⇠ {tx('pasteInto')}
          </button>
        ) : null}
        {pickedLayers ? (
          <button
            type="button"
            className="wp-img-bar-btn"
            title={tx('imageSeparateHint')}
            onClick={() => {
              const dom = editor.view.nodeDOM(picked.pos)
              const img =
                dom instanceof HTMLImageElement
                  ? dom
                  : (dom as HTMLElement | null)?.querySelector?.('img')
              const tr = separateTr(editor.state, picked.pos, img?.naturalWidth ?? 0)
              if (tr) editor.view.dispatch(tr.scrollIntoView())
            }}
          >
            {tx('imageSeparate')}
          </button>
        ) : null}
        <label className="wp-img-bar-field">
          <span>{tx('manuscriptImageWrap')}</span>
          <select
            aria-label={tx('manuscriptImageWrap')}
            value={parsed.wrap}
            onChange={(e) => apply({ wrap: e.target.value as ImageWrap })}
          >
            {WRAPS.map((w) => (
              <option key={w} value={w}>
                {tx(`wrap_${w}` as ManuscriptStringKey)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div
        className="wp-img-handle"
        role="slider"
        aria-label={tx('manuscriptImageResize')}
        aria-valuenow={Number(widthText) || undefined}
        aria-valuemin={MIN_IMAGE_WIDTH}
        aria-valuemax={MAX_IMAGE_WIDTH}
        title={tx('manuscriptImageResize')}
        style={{ top: picked.rect.bottom - 7, left: picked.rect.right - 7 }}
        onPointerDown={onHandleDown}
        onPointerMove={onHandleMove}
        onPointerUp={onHandleUp}
      />
    </>
  )
}
