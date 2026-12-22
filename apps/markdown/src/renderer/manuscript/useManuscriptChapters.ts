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
import type { Transaction } from '@tiptap/pm/state'
import { setImageBaseOverride } from '../editor/localImage'
import type { ManuscriptBridge, ManuscriptResume } from '../../shared/manuscript-ipc'
import { setChapterPath } from './changeTags'
import { tabKeyPlugin, tabKeyPluginKey } from './tabKey'
import { writingKeysPlugin, writingKeysPluginKey } from './writingKeys'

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
  /** the editor calls this after a manual (Ctrl+S) save that left the document clean */
  manualSavedRef: MutableRefObject<(() => void) | null>
}

export function useManuscriptChapters(deps: ManuscriptChapterDeps): {
  openChapter: (rel: string, title: string) => Promise<boolean>
  renameChapter: (title: string) => void
  /** the open chapter's title, while the tab shows a chapter */
  title: string | null
  releaseChapter: () => Promise<void>
  saveNow: () => Promise<boolean>
} {
  const { bridge, editor, filePath, dirtyRef, save, load, markClean, manualSavedRef } = deps
  const chapterRef = useRef<string | null>(null)
  const busyRef = useRef(false)
  const [title, setTitle] = useState<string | null>(null)

  // a chapter asked for while another is still opening: the last ask wins, right after
  const queuedRef = useRef<{ rel: string; title: string; done: (ok: boolean) => void } | null>(null)
  const openChapter = useCallback(
    async (rel: string, title: string): Promise<boolean> => {
      if (!bridge) return false
      if (busyRef.current) {
        queuedRef.current?.done(false)
        return new Promise<boolean>((done) => {
          queuedRef.current = { rel, title, done }
        })
      }
      busyRef.current = true
      try {
        if (dirtyRef.current && !(await save(false))) return false
        const opened = await bridge.openChapter(rel, title)
        // the chapter's pictures (assets/…) are relative to the manuscript folder
        setImageBaseOverride(manuscriptRootOf(opened.path, rel))
        setChapterPath(opened.path)
        load(opened.path, opened.text)
        chapterRef.current = opened.path
        setTitle(title)
        markClean()
        // a double click opens the chapter twice and shows its name box: leave the focus there
        if (!(document.activeElement instanceof HTMLInputElement)) editor?.view.focus()
        return true
      } catch (error) {
        console.error('[wordpad2] open chapter failed:', error)
        return false
      } finally {
        busyRef.current = false
        const next = queuedRef.current
        queuedRef.current = null
        if (next) void openChapter(next.rel, next.title).then(next.done)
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
    editor.registerPlugin(writingKeysPlugin(editor), (plugin, others) => [plugin, ...others])
    editor.registerPlugin(tabKeyPlugin())
    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin([writingKeysPluginKey, tabKeyPluginKey])
    }
  }, [editor, onChapter])

  // another document in this tab: its pictures resolve beside it again
  useEffect(() => {
    if (!onChapter) setImageBaseOverride(null)
  }, [onChapter])

  // "saved and quit" (the old wordpad app): a Ctrl+S on a chapter with no edit after it
  // means the next launch starts with a blank document instead of this chapter
  const startNewRef = useRef(false)
  useEffect(() => {
    manualSavedRef.current = onChapter
      ? () => {
          startNewRef.current = true
          void bridge?.session({ startNew: true })
        }
      : null
    return () => {
      manualSavedRef.current = null
    }
  }, [bridge, manualSavedRef, onChapter])
  useEffect(() => {
    if (!editor || !onChapter) return
    let timer: number | undefined
    let live = true
    const tick = () => {
      timer = undefined
      if (!dirtyRef.current) return
      // saved while a Korean syllable is still open too: the IME keeps the last one open until the
      // next key, so waiting for it would leave a pause unsaved. Saving only reads the document.
      // a save already running (or one that failed) turns this one away: try again a little later
      void save(true).then((ok) => {
        if (live && !ok && dirtyRef.current && timer === undefined) schedule(MANUSCRIPT_RETRY_MS)
      })
    }
    const schedule = (delay = MANUSCRIPT_SAVE_DELAY_MS) => {
      if (timer !== undefined) window.clearTimeout(timer)
      timer = window.setTimeout(tick, delay)
    }
    const onUpdate = ({ transaction }: { transaction: Transaction }) => {
      // a real edit (not a fold toggle) ends "saved and quit"
      if (startNewRef.current && transaction.docChanged && !transaction.getMeta('uiOnly')) {
        startNewRef.current = false
        void bridge?.session({ startNew: false })
      }
      schedule()
    }
    editor.on('update', onUpdate)
    return () => {
      live = false
      editor.off('update', onUpdate)
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [bridge, dirtyRef, editor, onChapter, save])

  // write unsaved edits now (before a snapshot is taken or restored)
  const saveNow = useCallback(
    async (): Promise<boolean> => !dirtyRef.current || save(false),
    [dirtyRef, save],
  )

  const renameChapter = useCallback(
    (next: string) => {
      setTitle(next)
      void bridge?.chapterTitle(next)
    },
    [bridge],
  )

  return { openChapter, releaseChapter, saveNow, renameChapter, title: onChapter ? title : null }
}

/** whether the manuscript pane is shown, and its width, kept across restarts */
export function useManuscriptPaneState(bridge: ManuscriptBridge | undefined): {
  /** the manuscript this tab reopens at launch, until the pane has taken it */
  resume: ManuscriptResume | null
  clearResume: () => void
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
  // a tab the shell opened at launch to bring the last manuscript back
  const [resume, setResume] = useState<ManuscriptResume | null>(null)
  useEffect(() => {
    if (!bridge) return
    void bridge
      .resume()
      .then((found) => {
        if (!found) return
        setResume(found)
        setOpenState(true)
      })
      .catch(() => {})
  }, [bridge])
  const clearResume = useCallback(() => setResume(null), [])

  return { resume, clearResume, open, setOpen, width, setWidth }
}

const PANE_OPEN_KEY = 'wordpad2.showManuscript'
const PANE_WIDTH_KEY = 'wordpad2.manuscriptWidth'

/** the manuscript folder of a chapter file: its path without the chapter's own path inside the folder */
export function manuscriptRootOf(path: string, rel: string): string | null {
  const p = path.replace(/\\/g, '/')
  const r = rel.replace(/\\/g, '/').replace(/^\.\//, '')
  if (!p.endsWith('/' + r)) return null
  return path.slice(0, path.length - r.length - 1)
}
