/**
 * wordpad2: the back end of manuscript folders in the markdown editor. A tab
 * reaches a folder only after a person picked it in the system folder dialog,
 * or reopens one from the recent list of folders picked before; one folder per
 * tab, dropped when the tab closes. File access goes through `folderStore`,
 * which keeps every path inside that folder.
 */
import { statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { BrowserWindow, dialog, ipcMain, type WebContents } from 'electron'
import type { ProjectStore } from '@wordpad2/manuscript'
import {
  MANUSCRIPT_CHANNELS,
  RECENT_MANUSCRIPTS_MAX,
  type ManuscriptFolder,
} from '../shared/manuscript-ipc'
import { folderStore } from './manuscript-fs'

export interface ManuscriptMainDeps {
  /** the JSON file that keeps the recent folders (under userData) */
  recentFile: () => string
}

type Sender = Pick<WebContents, 'id' | 'once'>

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

export function registerManuscriptIpc(deps: ManuscriptMainDeps): void {
  const stores = new Map<number, ProjectStore>()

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
    const dir = resolve(file, '..')
    await folderStore(dir).write(basename(file), JSON.stringify(list, null, 2))
  }

  function grant(sender: Sender, root: string): ManuscriptFolder {
    const store = folderStore(root)
    const first = !stores.has(sender.id)
    stores.set(sender.id, store)
    if (first) sender.once('destroyed', () => stores.delete(sender.id))
    return { root, label: store.label }
  }

  function storeOf(sender: Sender): ProjectStore {
    const store = stores.get(sender.id)
    if (!store) throw new Error('manuscript: no manuscript folder open in this tab')
    return store
  }

  ipcMain.handle(MANUSCRIPT_CHANNELS.pick, async (e) => {
    const sender = e.sender as WebContents
    const owner = BrowserWindow.fromWebContents(sender)
    const options = { properties: ['openDirectory', 'createDirectory'] as const }
    const answer = owner
      ? await dialog.showOpenDialog(owner, { properties: [...options.properties] })
      : await dialog.showOpenDialog({ properties: [...options.properties] })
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
}
