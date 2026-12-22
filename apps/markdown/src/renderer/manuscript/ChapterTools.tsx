// wordpad2 fork: the status bar's text tools of a chapter (case, sorting, copying a look) and the
// band of codes under the text (WordPerfect's Reveal Codes, Alt+F3)
import { useEffect, useReducer, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import type { Mark } from '@tiptap/pm/model'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import type { CaseMode, SortMode } from '@wordpad2/manuscript'
import { TRACK_DELETE, TRACK_INSERT } from './changeTags'
import { HelpDialog } from './HelpDialog'
import { useManuscriptText, type ManuscriptStringKey } from './strings'
import {
  applyLook,
  canRemove,
  changeCase,
  copyLook,
  removeCode,
  revealCodes,
  sortBlocks,
  type Code,
} from './textTools'

const CASES: [CaseMode, ManuscriptStringKey][] = [
  ['lower', 'manuscriptCaseLower'],
  ['upper', 'manuscriptCaseUpper'],
  ['title', 'manuscriptCaseTitle'],
]
const SORTS: [SortMode, ManuscriptStringKey][] = [
  ['asc', 'manuscriptSortAsc'],
  ['desc', 'manuscriptSortDesc'],
  ['numAsc', 'manuscriptSortNumAsc'],
  ['numDesc', 'manuscriptSortNumDesc'],
]

/** kept over a change of chapter */
let copied: readonly Mark[] | null = null

export function ChapterTools({
  editor,
  codesOpen,
  onToggleCodes,
}: {
  editor: Editor
  codesOpen: boolean
  onToggleCodes: () => void
}) {
  const tx = useManuscriptText()
  const menu = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const [brush, setBrush] = useState(false)
  const [help, setHelp] = useState(false)
  const [, copiedOnce] = useReducer((n: number) => n + 1, 0)

  const run = (make: (state: EditorState) => Transaction | null) => {
    menu.current?.hidePopover()
    const tr = make(editor.state)
    if (tr) editor.view.dispatch(tr)
    editor.view.focus()
  }
  const copy = (thenBrush: boolean) =>
    run((state) => {
      copied = copyLook(state)
      copiedOnce()
      setBrush(thenBrush)
      return null
    })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || editor.view.composing) return
      if (e.key === 'F1' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        setHelp(true)
        return
      }
      if (e.altKey && !e.ctrlKey && !e.shiftKey && e.key === 'F3') {
        e.preventDefault()
        onToggleCodes()
      } else if (
        e.ctrlKey &&
        e.shiftKey &&
        !e.altKey &&
        e.code === 'KeyK' &&
        editor.view.hasFocus()
      ) {
        e.preventDefault()
        e.stopPropagation()
        const tr = changeCase(editor.state, 'toggle')
        if (tr) editor.view.dispatch(tr)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [editor, onToggleCodes])

  // the brush: the next text picked with the mouse takes the look; Esc puts the brush down
  useEffect(() => {
    if (!brush) return
    const dom = editor.view.dom
    dom.classList.add('wp-brush')
    const onUp = () =>
      // after the editor has read the selection
      setTimeout(() => {
        if (editor.isDestroyed || editor.state.selection.empty) return
        const tr = applyLook(editor.state, copied ?? [])
        if (tr) editor.view.dispatch(tr)
        setBrush(false)
      })
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBrush(false)
    }
    dom.addEventListener('mouseup', onUp)
    window.addEventListener('keydown', onEsc, true)
    return () => {
      dom.classList.remove('wp-brush')
      dom.removeEventListener('mouseup', onUp)
      window.removeEventListener('keydown', onEsc, true)
    }
  }, [brush, editor])

  const item = (label: string, onClick: () => void, disabled = false, keys = '') => (
    <button key={label} type="button" className="wp-tt-item" disabled={disabled} onClick={onClick}>
      <span>{label}</span>
      {keys && <kbd>{keys}</kbd>}
    </button>
  )

  return (
    <>
      <button
        ref={button}
        type="button"
        className="wp-count-button"
        popoverTarget="wp-text-tools"
        aria-pressed={brush || undefined}
      >
        {tx(brush ? 'manuscriptBrushOn' : 'manuscriptTextTools')}
      </button>
      <div
        ref={menu}
        id="wp-text-tools"
        className="wp-tt"
        popover="auto"
        aria-label={tx('manuscriptTextTools')}
        onBeforeToggle={(e) => {
          if (e.newState !== 'open') return
          const at = button.current!.getBoundingClientRect()
          e.currentTarget.style.left = `${at.left}px`
          e.currentTarget.style.bottom = `${window.innerHeight - at.top + 4}px`
        }}
      >
        <h3 className="wp-wt-h">{tx('manuscriptCase')}</h3>
        {CASES.map(([mode, label]) => item(tx(label), () => run((s) => changeCase(s, mode))))}
        {item(
          tx('manuscriptCaseToggle'),
          () => run((s) => changeCase(s, 'toggle')),
          false,
          'Ctrl+Shift+K',
        )}
        <h3 className="wp-wt-h">{tx('manuscriptSort')}</h3>
        {SORTS.map(([mode, label]) => item(tx(label), () => run((s) => sortBlocks(s, mode))))}
        <p className="wp-wt-hint">{tx('manuscriptSortHint')}</p>
        <h3 className="wp-wt-h">{tx('manuscriptLook')}</h3>
        {item(tx('manuscriptLookCopy'), () => copy(false))}
        {item(tx('manuscriptLookPaste'), () => run((s) => applyLook(s, copied ?? [])), !copied)}
        {item(tx('manuscriptLookBrush'), () => copy(true))}
        <h3 className="wp-wt-h">{tx('manuscriptCodes')}</h3>
        {item(
          tx(codesOpen ? 'manuscriptCodesHide' : 'manuscriptCodesShow'),
          () => {
            menu.current?.hidePopover()
            onToggleCodes()
          },
          false,
          'Alt+F3',
        )}
        <h3 className="wp-wt-h">{tx('manuscript')}</h3>
        {item(
          tx('manuscriptHelp'),
          () => {
            menu.current?.hidePopover()
            setHelp(true)
          },
          false,
          'F1',
        )}
      </div>
      {help && (
        <HelpDialog
          onClose={() => {
            setHelp(false)
            editor.view.focus()
          }}
        />
      )}
    </>
  )
}

const NAMES: Record<string, ManuscriptStringKey> = {
  bold: 'manuscriptCodeBold',
  italic: 'manuscriptCodeItalic',
  underline: 'manuscriptCodeUnderline',
  strike: 'manuscriptCodeStrike',
  highlight: 'manuscriptCodeHighlight',
  code: 'manuscriptCodeCode',
  link: 'manuscriptCodeLink',
  [TRACK_INSERT]: 'manuscriptCodeInserted',
  [TRACK_DELETE]: 'manuscriptCodeDeleted',
  bulletList: 'manuscriptCodeBullets',
  orderedList: 'manuscriptCodeNumbers',
  taskList: 'manuscriptCodeTasks',
  blockquote: 'manuscriptCodeQuote',
  tableCell: 'manuscriptCodeCell',
  tableHeader: 'manuscriptCodeCell',
  footnoteDefinition: 'manuscriptCodeNote',
  footnoteReference: 'manuscriptCodeNote',
  heading: 'manuscriptCodeHeading',
  hardBreak: 'manuscriptCodeBreak',
  image: 'manuscriptCodePicture',
  inlineMath: 'manuscriptCodeMath',
}

export function CodesBand({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const tx = useManuscriptText()
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    editor.on('transaction', redraw)
    return () => void editor.off('transaction', redraw)
  }, [editor])

  const label = (name: string, detail = '') =>
    `${name in NAMES ? tx(NAMES[name]!) : name}${detail && ` ${detail.slice(0, 40)}`}`
  const face = (code: Code): string => {
    if (code.kind === 'open') return `[${label(code.mark, code.detail)} ▸]`
    if (code.kind === 'close') return `[◂ ${label(code.mark, code.detail)}]`
    if (code.kind === 'block') return `[${label(code.name, code.detail)}]`
    return code.kind === 'atom' ? `[${label(code.name)}]` : ''
  }
  const goTo = (pos: number) => {
    editor.commands.setTextSelection(pos)
    editor.view.focus()
  }
  const remove = (code: Code) => {
    const tr = removeCode(editor.state, code)
    if (tr) editor.view.dispatch(tr)
    editor.view.focus()
  }

  const codes = revealCodes(editor.state)
  return (
    <section className="wp-codes" aria-label={tx('manuscriptCodes')}>
      <div className="wp-codes-head">
        <strong>{tx('manuscriptCodes')}</strong>
        <span className="wp-wt-hint">{tx('manuscriptCodesHint')}</span>
        <button type="button" className="wp-count-button" onClick={onClose}>
          {tx('manuscriptCountClose')}
        </button>
      </div>
      {/* the editor keeps the focus and its selection */}
      <div className="wp-codes-body" onMouseDown={(e) => e.preventDefault()}>
        {codes.length === 0 && <span className="wp-wt-hint">{tx('manuscriptCodesNone')}</span>}
        {codes.map((code, i) =>
          code.kind === 'cursor' ? (
            <span key={i} className="wp-codes-cursor" aria-hidden>
              ◆
            </span>
          ) : code.kind === 'text' ? (
            <span key={i} onClick={() => goTo(code.pos)}>
              {code.text.replace(/ /g, '·')}
            </span>
          ) : code.kind === 'atom' ? (
            <button key={i} type="button" className="wp-code" onClick={() => goTo(code.pos)}>
              {face(code)}
            </button>
          ) : (
            <button
              key={i}
              type="button"
              className="wp-code"
              disabled={!canRemove(code)}
              title={canRemove(code) ? tx('manuscriptCodeRemove') : undefined}
              onClick={() => remove(code)}
            >
              {face(code)}
            </button>
          ),
        )}
      </div>
    </section>
  )
}
