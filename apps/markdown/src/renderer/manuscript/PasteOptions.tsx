// wordpad2 fork: the paste options bar under a picture just pasted into a chapter (like Word's paste
// options button). What is picked is used for the next paste too (the old wordpad's showPasteOptions).
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import {
  findImage,
  imageBefore,
  makeBeside,
  makeOwnLine,
  pastePrefs,
  rowWidth,
  savePastePrefs,
  shrinkRow,
  unshrinkRow,
} from './pasteImages'
import { useManuscriptText } from './strings'

/** where the picture with this file is drawn, or null when it is gone */
function rectOf(editor: Editor, src: string): DOMRect | null {
  const hit = findImage(editor.state.doc, src)
  if (!hit) return null
  const dom = editor.view.nodeDOM(hit.pos)
  const img =
    dom instanceof HTMLImageElement ? dom : (dom as HTMLElement | null)?.querySelector?.('img')
  return img ? img.getBoundingClientRect() : null
}

export function PasteOptions(props: {
  editor: Editor
  src: string
  onClose: () => void
  /** 앞 그림 안에 넣기 (shown only when a picture is before it) */
  onInto?: () => void
}) {
  const { editor, src, onClose, onInto } = props
  const tx = useManuscriptText()
  const barRef = useRef<HTMLDivElement | null>(null)
  const [rect, setRect] = useState<DOMRect | null>(() => rectOf(editor, src))
  const [prefs, setPrefs] = useState(pastePrefs)
  const [size, setSize] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const place = () => {
      const r = rectOf(editor, src)
      if (r) setRect(r)
      else onClose()
    }
    // any click or key outside the bar ends it
    const outside = (e: Event) => {
      if (!barRef.current?.contains(e.target as Node)) onClose()
    }
    editor.on('update', place)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', outside, true)
    return () => {
      editor.off('update', place)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', outside, true)
    }
  }, [editor, src, onClose])

  useLayoutEffect(() => {
    const el = barRef.current
    if (el && (el.offsetWidth !== size.w || el.offsetHeight !== size.h))
      setSize({ w: el.offsetWidth, h: el.offsetHeight })
  }, [rect, prefs, size.w, size.h])

  if (!rect) return null

  const shrinkHere = () => {
    const hit = findImage(editor.state.doc, src)
    if (hit) shrinkRow(editor, hit.pos, rowWidth(editor, hit.pos))
  }
  const choose = (change: Partial<typeof prefs>, run: () => void) => {
    savePastePrefs(change)
    setPrefs(pastePrefs())
    run()
  }
  const button = (label: string, hint: string, pressed: boolean | null, run: () => void) => (
    <button
      type="button"
      className="wp-img-bar-btn"
      title={hint}
      aria-pressed={pressed === null ? undefined : pressed}
      onClick={run}
    >
      {label}
    </button>
  )
  const hit = findImage(editor.state.doc, src)
  const canInto = Boolean(onInto && hit && imageBefore(editor.state.doc, hit.pos))
  const left = Math.max(4, Math.min(rect.left, window.innerWidth - size.w - 4))
  const top = Math.max(4, Math.min(rect.bottom + 4, window.innerHeight - size.h - 4))

  return (
    <div
      ref={barRef}
      className="wp-img-bar wp-paste-options"
      role="toolbar"
      aria-label={tx('pasteOptions')}
      title={tx('pasteOptionsHint')}
      style={{ top, left }}
      // the buttons do not take the cursor from the chapter
      onMouseDown={(e) => e.preventDefault()}
    >
      <span className="wp-img-bar-label">{tx('pastePlace')}</span>
      {button(tx('pasteBeside'), tx('pasteBesideHint'), prefs.place === 'beside', () =>
        choose({ place: 'beside' }, () => {
          makeBeside(editor, src)
          if (pastePrefs().overflow === 'shrink') shrinkHere()
        }),
      )}
      {button(tx('pasteOwnLine'), tx('pasteOwnLineHint'), prefs.place === 'own-line', () =>
        choose({ place: 'own-line' }, () => {
          unshrinkRow(editor, src)
          makeOwnLine(editor, src)
        }),
      )}
      <span className="wp-img-bar-label">{tx('pasteOverflow')}</span>
      {button(tx('pasteWrap'), tx('pasteWrapHint'), prefs.overflow === 'wrap', () =>
        choose({ overflow: 'wrap' }, () => unshrinkRow(editor, src)),
      )}
      {button(tx('pasteShrink'), tx('pasteShrinkHint'), prefs.overflow === 'shrink', () =>
        choose({ overflow: 'shrink' }, shrinkHere),
      )}
      {canInto
        ? button(tx('pasteInto'), tx('pasteIntoHint'), null, () => {
            onClose()
            onInto!()
          })
        : null}
      <button
        type="button"
        className="wp-img-bar-btn"
        title={tx('pasteClose')}
        aria-label={tx('pasteClose')}
        onClick={onClose}
      >
        ✕
      </button>
    </div>
  )
}
