// wordpad2 fork: the count in the status bar opens the chapter's counts, with 200-letter manuscript
// sheets (wordpad src/ui/Dialogs.tsx, WordCountDialog)
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { docStats, type DocStats } from '@wordpad2/manuscript'
import { TRACK_DELETE } from './changeTags'
import { useManuscriptText, type ManuscriptStringKey } from './strings'

/** the text of each line between two places, without tracked deletions */
export function linesOf(doc: PMNode, from = 0, to = doc.content.size): string[] {
  const out: string[] = []
  doc.nodesBetween(from, to, (block, start) => {
    if (!block.isTextblock) return true
    let line = ''
    block.forEach((node, offset) => {
      const at = start + 1 + offset
      if (node.type.name === 'hardBreak' && at >= from && at < to) line += '\n'
      if (!node.isText || node.marks.some((m) => m.type.name === TRACK_DELETE)) return
      line += node.text!.slice(Math.max(0, from - at), Math.max(0, to - at))
    })
    out.push(line)
    return false
  })
  return out
}

const ROWS: [ManuscriptStringKey, keyof DocStats][] = [
  ['manuscriptCountChars', 'chars'],
  ['manuscriptCountNoSpace', 'noSpace'],
  ['manuscriptCountWords', 'words'],
  ['manuscriptCountParagraphs', 'paragraphs'],
  ['manuscriptCountSheets', 'manuscriptPages'],
]

function CountDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const tx = useManuscriptText()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  const { doc, selection } = editor.state
  const all = docStats(linesOf(doc))
  const picked = selection.empty ? null : docStats(linesOf(doc, selection.from, selection.to))
  return (
    <dialog
      ref={ref}
      className="wp-wt wp-count"
      aria-labelledby="wp-count-title"
      onClose={() => {
        onClose()
        editor.view.focus()
      }}
    >
      <h2 id="wp-count-title" className="wp-wt-title">
        {tx('manuscriptCount')}
      </h2>
      <div className="wp-wt-body">
        <table className="wp-count-table">
          <thead>
            <tr>
              <td />
              <th scope="col">{tx('manuscriptCountChapter')}</th>
              {picked && <th scope="col">{tx('manuscriptCountSelection')}</th>}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([label, key]) => (
              <tr key={key}>
                <th scope="row">{tx(label)}</th>
                <td>{all[key].toLocaleString()}</td>
                {picked && <td>{picked[key].toLocaleString()}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="wp-wt-hint">{tx('manuscriptCountHint')}</p>
      </div>
      <div className="wp-wt-foot">
        <button type="button" className="wp-wt-btn" onClick={() => ref.current?.close()}>
          {tx('manuscriptCountClose')}
        </button>
      </div>
    </dialog>
  )
}

export function ChapterCount({ editor, children }: { editor: Editor; children: ReactNode }) {
  const tx = useManuscriptText()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="wp-count-button"
        title={tx('manuscriptCount')}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {open && <CountDialog editor={editor} onClose={() => setOpen(false)} />}
    </>
  )
}
