/**
 * wordpad2: the back end of manuscript folders in the markdown editor. A tab
 * reaches a folder only after a person picked it in the system folder dialog,
 * or reopens one from the recent list of folders picked before; one folder per
 * tab, dropped when the tab closes. File access goes through `folderStore`,
 * which keeps every path inside that folder.
 */
import { readFileSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { BrowserWindow, dialog, ipcMain, type WebContents } from 'electron'
import type { ProjectStore } from '@wordpad2/manuscript'
import {
  MANUSCRIPT_CHANNELS,
  RECENT_MANUSCRIPTS_MAX,
  type ManuscriptFolder,
  type ManuscriptResume,
  type ManuscriptSession,
  type OpenedChapter,
} from '../shared/manuscript-ipc'
import { folderStore, resolveInside } from './manuscript-fs'

type Sender = Pick<WebContents, 'id' | 'once'>

export interface ManuscriptMainDeps {
  /** the JSON file that keeps the recent folders (under userData) */
  recentFile: () => string
  /** the JSON file that keeps what reopens at the next launch (under userData) */
  sessionFile: () => string
  /**
   * make `path` this tab's open and save target, the way a file opened from
   * the disk is (the editor's normal save, save guard and recovery copy then
   * work on the chapter file)
   */
  adoptFile: (sender: Sender, path: string) => Promise<void>
  /** stop treating the path as the tab's open and save target, if it still is */
  releaseFile: (sender: Sender, path: string) => void
}

interface Granted {
  root: string
  store: ProjectStore
}

function isFolder(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function sameFolder(a: string, b: string): boolean {
  const x = resolve(a)
  const y = resolve(b)
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y
}

/** the session file's name under userData (shared with the shell's launch) */
export const MANUSCRIPT_SESSION_FILE = 'wordpad2-manuscript-session.json'

/** a session as read from disk: null unless its folder is still there */
function validSession(raw: unknown): ManuscriptSession | null {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Record<string, unknown>
  if (typeof s.root !== 'string' || !isFolder(s.root)) return null
  const chapter =
    typeof s.chapter === 'string' && resolveInside(s.root, s.chapter) && /\.md$/i.test(s.chapter)
      ? s.chapter
      : undefined
  return {
    root: s.root,
    ...(chapter ? { chapter } : {}),
    ...(chapter && typeof s.title === 'string' ? { title: s.title } : {}),
    startNew: s.startNew === true,
  }
}

/** the manuscript to reopen at launch, or null (none remembered, or its folder is gone) */
export function manuscriptToResume(sessionFile: string): ManuscriptSession | null {
  try {
    return validSession(JSON.parse(readFileSync(sessionFile, 'utf8')))
  } catch {
    return null
  }
}

/** tabs the shell opened at launch to reopen a manuscript, by webContents id */
const queuedResume = new Map<number, ManuscriptSession>()

export function queueManuscriptResume(webContentsId: number, session: ManuscriptSession): void {
  queuedResume.set(webContentsId, session)
}

/** the shell names a tab after the chapter open in it (set once by the shell) */
let chapterHook: ((wc: WebContents, path: string, title: string) => void) | null = null

export function setManuscriptChapterHook(
  hook: (wc: WebContents, path: string, title: string) => void,
): void {
  chapterHook = hook
}

const cleanTitle = (title: unknown): string | null =>
  typeof title === 'string' && title.trim() ? title.trim().slice(0, 200) : null

/** the manuscript folders open in some tab: their pictures (assets/) may be shown */
let openRoots: () => string[] = () => []

export function manuscriptImageRoots(): string[] {
  return openRoots()
}

export function registerManuscriptIpc(deps: ManuscriptMainDeps): void {
  const granted = new Map<number, Granted>()
  openRoots = () => [...new Set([...granted.values()].map((g) => g.root))]
  /** the chapter file each tab opened last */
  const chapterOf = new Map<number, string>()

  async function readRecent(): Promise<string[]> {
    try {
      const raw: unknown = JSON.parse(await readFile(deps.recentFile(), 'utf8'))
      return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }

  async function remember(root: string): Promise<void> {
    const list = [root, ...(await readRecent()).filter((x) => !sameFolder(x, root))].slice(
      0,
      RECENT_MANUSCRIPTS_MAX,
    )
    const file = deps.recentFile()
    // the list lives in userData, outside any manuscript: write it the same atomic way
    await folderStore(resolve(file, '..')).write(basename(file), JSON.stringify(list, null, 2))
  }

  function grant(sender: Sender, root: string): ManuscriptFolder {
    const store = folderStore(root)
    const first = !granted.has(sender.id)
    granted.set(sender.id, { root, store })
    if (first) {
      sender.once('destroyed', () => {
        granted.delete(sender.id)
        chapterOf.delete(sender.id)
      })
    }
    return { root, label: store.label }
  }

  function grantedTo(sender: Sender): Granted {
    const entry = granted.get(sender.id)
    if (!entry) throw new Error('manuscript: no manuscript folder open in this tab')
    return entry
  }
  const storeOf = (sender: Sender): ProjectStore => grantedTo(sender).store

  ipcMain.handle(MANUSCRIPT_CHANNELS.pick, async (e) => {
    const sender = e.sender as WebContents
    const owner = BrowserWindow.fromWebContents(sender)
    const properties: Array<'openDirectory' | 'createDirectory'> = [
      'openDirectory',
      'createDirectory',
    ]
    const answer = owner
      ? await dialog.showOpenDialog(owner, { properties })
      : await dialog.showOpenDialog({ properties })
    const root = answer.canceled ? undefined : answer.filePaths[0]
    if (!root) return null
    await remember(root)
    return grant(sender, root)
  })

  ipcMain.handle(MANUSCRIPT_CHANNELS.openRecent, async (e, root: unknown) => {
    if (typeof root !== 'string') return null
    const known = (await readRecent()).find((x) => sameFolder(x, root))
    if (!known || !isFolder(known)) return null
    await remember(known)
    return grant(e.sender as WebContents, known)
  })

  ipcMain.handle(MANUSCRIPT_CHANNELS.recent, () => readRecent())

  ipcMain.handle(MANUSCRIPT_CHANNELS.read, async (e, path: unknown) =>
    storeOf(e.sender).read(path as string),
  )
  ipcMain.handle(MANUSCRIPT_CHANNELS.write, async (e, path: unknown, text: unknown) =>
    storeOf(e.sender).write(path as string, text as string),
  )
  ipcMain.handle(MANUSCRIPT_CHANNELS.remove, async (e, path: unknown) =>
    storeOf(e.sender).remove(path as string),
  )
  ipcMain.handle(MANUSCRIPT_CHANNELS.readBytes, async (e, path: unknown) =>
    storeOf(e.sender).readBytes(path as string),
  )
  ipcMain.handle(MANUSCRIPT_CHANNELS.writeBytes, async (e, path: unknown, bytes: unknown) =>
    storeOf(e.sender).writeBytes(path as string, bytes as Uint8Array),
  )

  ipcMain.handle(
    MANUSCRIPT_CHANNELS.openChapter,
    async (e, rel: unknown, title?: unknown): Promise<OpenedChapter> => {
      const sender = e.sender as WebContents
      const { root, store } = grantedTo(sender)
      const full = resolveInside(root, rel)
      if (!full) throw new Error('manuscript: path outside the manuscript folder')
      if (!/\.md$/i.test(full)) throw new Error('manuscript: a chapter is a .md file')
      const path = rel as string
      let text = await store.read(path)
      if (text === null) {
        text = ''
        await store.write(path, text)
      }
      await deps.adoptFile(sender, full)
      chapterOf.set(sender.id, full)
      const name = cleanTitle(title)
      if (name) chapterHook?.(sender, full, name)
      return { path: full, text }
    },
  )

  // calls are written one after another, in the order they came: each merges into what the one
  // before wrote (two at once would both start from the same old file, and one would be lost)
  let sessionTail: Promise<unknown> = Promise.resolve()
  ipcMain.handle(MANUSCRIPT_CHANNELS.session, (e, patch: unknown) => {
    const step = sessionTail.then(() => writeSession(e.sender.id, patch))
    sessionTail = step.catch(() => {})
    return step
  })

  const writeSession = async (senderId: number, patch: unknown): Promise<void> => {
    const file = deps.sessionFile()
    const store = folderStore(resolve(file, '..'))
    if (patch === null) {
      await store.remove(basename(file))
      return
    }
    const own = granted.get(senderId)
    if (!own || !patch || typeof patch !== 'object') return
    const p = patch as Partial<ManuscriptSession>
    const before = manuscriptToResume(file)
    const base: ManuscriptSession =
      before && sameFolder(before.root, own.root) ? before : { root: own.root }
    const next = validSession({
      ...base,
      ...(typeof p.chapter === 'string' ? { chapter: p.chapter, title: p.title } : {}),
      ...(typeof p.startNew === 'boolean' ? { startNew: p.startNew } : {}),
      root: own.root,
    })
    if (next) await store.write(basename(file), JSON.stringify(next, null, 2))
  }

  ipcMain.handle(MANUSCRIPT_CHANNELS.resume, async (e): Promise<ManuscriptResume | null> => {
    const session = queuedResume.get(e.sender.id)
    queuedResume.delete(e.sender.id)
    if (!session || !isFolder(session.root)) return null
    const folder = grant(e.sender as WebContents, session.root)
    return {
      folder,
      ...(session.chapter ? { chapter: session.chapter } : {}),
      ...(session.title ? { title: session.title } : {}),
      startNew: session.startNew === true,
    }
  })

  ipcMain.handle(MANUSCRIPT_CHANNELS.chapterTitle, async (e, title: unknown) => {
    const path = chapterOf.get(e.sender.id)
    const name = cleanTitle(title)
    if (path && name) chapterHook?.(e.sender as WebContents, path, name)
  })

  ipcMain.handle(MANUSCRIPT_CHANNELS.releaseChapter, async (e) => {
    const sender = e.sender as WebContents
    const path = chapterOf.get(sender.id)
    chapterOf.delete(sender.id)
    if (path) deps.releaseFile(sender, path)
  })
}
