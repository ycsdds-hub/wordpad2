/**
 * wordpad2: how the markdown editor's tab takes a manuscript chapter. Opening
 * one saves the current document first (when it has unsaved changes), then
 * loads the chapter file through the editor's own load path, so the normal
 * save, save guard and recovery copy work on it. While a chapter is open its
 * edits are saved 0.8 s after typing stops, like the old wordpad app.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import type { Editor } from '@tiptap/core'
import type { ManuscriptBridge } from '../../shared/manuscript-ipc'

/** the old wordpad app's save delay after the last keystroke */
export const MANUSCRIPT_SAVE_DELAY_MS = 800
const MANUSCRIPT_RETRY_MS = 3000

export interface ManuscriptChapterDeps {
  bridge: ManuscriptBridge | undefined
  editor: Editor | null
  filePath: string | null
  dirtyRef: MutableRefObject<boolean>
  /** the editor's own save; true when the document was written */
  save: (auto: boolean) => Promise<boolean>
  /** the editor's own load: show `text` as the document at `path` */
  load: (path: string | null, text: string) => void
  /** mark the freshly loaded document as matching the disk */
  markClean: () => void
}

export function useManuscriptChapters(deps: ManuscriptChapterDeps): {
  openChapter: (rel: string) => Promise<boolean>
  releaseChapter: () => Promise<void>
  saveNow: () => Promise<boolean>
} {
  const { bridge, editor, filePath, dirtyRef, save, load, markClean } = deps
  const chapterRef = useRef<string | null>(null)
  const busyRef = useRef(false)

  const openChapter = useCallback(
    async (rel: string): Promise<boolean> => {
      if (!bridge || busyRef.current) return false
      busyRef.current = true
      try {
        if (dirtyRef.current && !(await save(false))) return false
        const opened = await bridge.openChapter(rel)
        load(opened.path, opened.text)
        chapterRef.current = opened.path
        markClean()
        editor?.view.focus()
        return true
      } catch (error) {
        console.error('[wordpad2] open chapter failed:', error)
        return false
      } finally {
        busyRef.current = false
      }
    },
    [bridge, dirtyRef, editor, load, markClean, save],
  )

  const releaseChapter = useCallback(async (): Promise<void> => {
    if (!bridge) return
    // the chapter is about to be deleted: drop its edits instead of writing them back
    markClean()
    chapterRef.current = null
    await bridge.releaseChapter()
    load(null, '')
    markClean()
  }, [bridge, load, markClean])

  const onChapter = filePath !== null && filePath === chapterRef.current
  useEffect(() => {
    if (!editor || !onChapter) return
    let timer: number | undefined
    let live = true
    const tick = () => {
      timer = undefined
      if (!dirtyRef.current) return
      // never interrupt a Korean IME composition: try again after it
      if (editor.view.composing) {
        timer = window.setTimeout(tick, MANUSCRIPT_SAVE_DELAY_MS)
        return
      }
      // a save already running (or one that failed) turns this one away: try again a little later
      void save(true).then((ok) => {
        if (live && !ok && dirtyRef.current && timer === undefined) schedule(MANUSCRIPT_RETRY_MS)
      })
    }
    const schedule = (delay = MANUSCRIPT_SAVE_DELAY_MS) => {
      if (timer !== undefined) window.clearTimeout(timer)
      timer = window.setTimeout(tick, delay)
    }
    const onUpdate = () => schedule()
    editor.on('update', onUpdate)
    return () => {
      live = false
      editor.off('update', onUpdate)
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [dirtyRef, editor, onChapter, save])

  // write unsaved edits now (before a snapshot is taken or restored)
  const saveNow = useCallback(
    async (): Promise<boolean> => !dirtyRef.current || save(false),
    [dirtyRef, save],
  )

  return { openChapter, releaseChapter, saveNow }
}

/** whether the manuscript pane is shown, and its width, kept across restarts */
export function useManuscriptPaneState(): {
  open: boolean
  setOpen: (update: (open: boolean) => boolean) => void
  width: number | undefined
  setWidth: (width: number) => void
} {
  const [open, setOpenState] = useState(() => localStorage.getItem(PANE_OPEN_KEY) === '1')
  const [width, setWidthState] = useState(
    () => Number(localStorage.getItem(PANE_WIDTH_KEY)) || undefined,
  )
  const setOpen = useCallback((update: (open: boolean) => boolean) => {
    setOpenState((prev) => {
      const next = update(prev)
      localStorage.setItem(PANE_OPEN_KEY, next ? '1' : '0')
      return next
    })
  }, [])
  const setWidth = useCallback((next: number) => {
    setWidthState(next)
    localStorage.setItem(PANE_WIDTH_KEY, String(next))
  }, [])
  return { open, setOpen, width, setWidth }
}

const PANE_OPEN_KEY = 'wordpad2.showManuscript'
const PANE_WIDTH_KEY = 'wordpad2.manuscriptWidth'
