// wordpad2 fork: tracked changes in the open chapter: Ctrl+Shift+E, and the bar over the text
import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { useManuscriptText } from './strings'
import {
  changeRanges,
  goToChange,
  resolveAll,
  resolveHere,
  saveTrackingPref,
  trackChangesKey,
  trackChangesPlugin,
  trackingPref,
} from './trackChanges'

/** whether tracking is on; kept across restarts */
export function useTracking(editor: Editor | null, inChapter: boolean) {
  const [on, setOn] = useState(trackingPref)
  useEffect(() => saveTrackingPref(on), [on])
  useEffect(() => {
    if (!editor || !inChapter || !on) return
    editor.registerPlugin(trackChangesPlugin())
    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin(trackChangesKey)
    }
  }, [editor, inChapter, on])
  useEffect(() => {
    if (!inChapter) return
    const onKey = (e: KeyboardEvent) => {
      // by the place of the key: with the Korean IME on, `key` is not a letter
      if (e.code !== 'KeyE' || !(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey) return
      // the old wordpad app's key; elsewhere it is inline code
      e.preventDefault()
      e.stopPropagation()
      setOn((was) => !was)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [inChapter])
  return { on, toggle: () => setOn((was) => !was) }
}

export function ChapterChanges({
  editor,
  on,
  onToggle,
}: {
  editor: Editor
  on: boolean
  onToggle: () => void
}) {
  const tx = useManuscriptText()
  const [count, setCount] = useState(0)
  useEffect(() => {
    const read = () => setCount(changeRanges(editor.state.doc).length)
    read()
    editor.on('update', read)
    return () => void editor.off('update', read)
  }, [editor])
  if (!on && !count) return null
  const button = (label: string, run: () => void) => (
    <button
      type="button"
      className="wp-ms-tool"
      disabled={!count}
      // keep the selection the button works on
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        run()
        editor.view.focus()
      }}
    >
      {label}
    </button>
  )
  return (
    <div className="wp-track-bar" role="toolbar" aria-label={tx('manuscriptTrackChanges')}>
      <button
        type="button"
        className="wp-ms-tool wp-track-toggle"
        aria-pressed={on}
        title={`${tx('manuscriptTrackChanges')} (Ctrl+Shift+E)`}
        onClick={onToggle}
      >
        {tx(on ? 'manuscriptTrackOn' : 'manuscriptTrackOff')}
      </button>
      <span className="wp-track-count">
        {tx('manuscriptChangeCount').replace('{n}', String(count))}
      </span>
      {button(tx('manuscriptPrevChange'), () => goToChange(editor, -1))}
      {button(tx('manuscriptNextChange'), () => goToChange(editor, 1))}
      {button(tx('manuscriptAcceptChange'), () => resolveHere(editor, true))}
      {button(tx('manuscriptRejectChange'), () => resolveHere(editor, false))}
      {button(tx('manuscriptAcceptAll'), () => resolveAll(editor, true))}
      {button(tx('manuscriptRejectAll'), () => resolveAll(editor, false))}
    </div>
  )
}
