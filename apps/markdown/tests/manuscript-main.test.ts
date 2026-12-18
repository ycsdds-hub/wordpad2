// @vitest-environment node
/**
 * wordpad2: the manuscript channels. A tab reaches a manuscript folder only
 * after a person picked it in the folder dialog (or it is one they picked
 * before, from the recent list); other tabs and other folders get nothing.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const handlers = new Map<string, (...args: unknown[]) => unknown>()
const dialogAnswer: { paths: string[]; canceled: boolean } = { paths: [], canceled: true }

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => handlers.set(channel, fn),
  },
  dialog: {
    showOpenDialog: vi.fn(async () => ({
      canceled: dialogAnswer.canceled,
      filePaths: dialogAnswer.paths,
    })),
  },
  BrowserWindow: { fromWebContents: () => null },
}))

import { MANUSCRIPT_CHANNELS } from '../src/shared/manuscript-ipc'
import {
  manuscriptImageRoots,
  manuscriptToResume,
  queueManuscriptResume,
  registerManuscriptIpc,
  setManuscriptChapterHook,
} from '../src/main/manuscript-main'

class FakeContents {
  private onDestroyed: (() => void) | null = null
  constructor(readonly id: number) {}
  isDestroyed(): boolean {
    return false
  }
  once(_event: 'destroyed', listener: () => void): void {
    this.onDestroyed = listener
  }
  destroy(): void {
    this.onDestroyed?.()
  }
}

const dirs: string[] = []
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'wordpad2-msm-'))
  dirs.push(dir)
  return dir
}

let userData = ''
const adopted: Array<{ id: number; path: string }> = []
const released: Array<{ id: number; path: string }> = []
const call = (sender: FakeContents, channel: string, ...args: unknown[]) =>
  handlers.get(channel)!({ sender }, ...args)

beforeEach(() => {
  handlers.clear()
  userData = tempDir()
  dialogAnswer.paths = []
  dialogAnswer.canceled = true
  adopted.length = 0
  released.length = 0
  registerManuscriptIpc({
    recentFile: () => join(userData, 'manuscripts.json'),
    sessionFile: () => join(userData, 'session.json'),
    adoptFile: async (sender, path) => {
      adopted.push({ id: sender.id, path })
    },
    releaseFile: (sender, path) => {
      released.push({ id: sender.id, path })
    },
  })
})
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('picking a manuscript folder', () => {
  it('answers null when the dialog is cancelled and grants nothing', async () => {
    const tab = new FakeContents(1)
    expect(await call(tab, MANUSCRIPT_CHANNELS.pick)).toBeNull()
    await expect(call(tab, MANUSCRIPT_CHANNELS.read, 'wordpad.json')).rejects.toThrow(
      /no manuscript/,
    )
  })

  it('grants the picked folder to that tab only, and remembers it', async () => {
    const root = tempDir()
    dialogAnswer.paths = [root]
    dialogAnswer.canceled = false
    const tab = new FakeContents(1)
    const other = new FakeContents(2)
    expect(await call(tab, MANUSCRIPT_CHANNELS.pick)).toEqual({
      root,
      label: root.split(/[\\/]/).pop(),
    })
    await call(tab, MANUSCRIPT_CHANNELS.write, 'scenes/1장.md', '글')
    expect(readFileSync(join(root, 'scenes', '1장.md'), 'utf8')).toBe('글')
    expect(await call(tab, MANUSCRIPT_CHANNELS.read, 'scenes/1장.md')).toBe('글')
    await expect(call(other, MANUSCRIPT_CHANNELS.read, 'scenes/1장.md')).rejects.toThrow(
      /no manuscript/,
    )
    expect(await call(other, MANUSCRIPT_CHANNELS.recent)).toEqual([root])
  })

  it('refuses paths outside the granted folder', async () => {
    const root = tempDir()
    dialogAnswer.paths = [root]
    dialogAnswer.canceled = false
    const tab = new FakeContents(1)
    await call(tab, MANUSCRIPT_CHANNELS.pick)
    await expect(call(tab, MANUSCRIPT_CHANNELS.write, '../escape.md', 'x')).rejects.toThrow(
      /outside/,
    )
    await expect(call(tab, MANUSCRIPT_CHANNELS.read, 7)).rejects.toThrow()
    await expect(call(tab, MANUSCRIPT_CHANNELS.write, 'a.md', 7)).rejects.toThrow()
  })

  it('drops the grant when the tab closes', async () => {
    const root = tempDir()
    dialogAnswer.paths = [root]
    dialogAnswer.canceled = false
    const tab = new FakeContents(1)
    await call(tab, MANUSCRIPT_CHANNELS.pick)
    tab.destroy()
    await expect(call(tab, MANUSCRIPT_CHANNELS.read, 'wordpad.json')).rejects.toThrow(
      /no manuscript/,
    )
  })
})

describe('reopening a recent manuscript', () => {
  it('grants only a folder that was picked before and still exists', async () => {
    const root = tempDir()
    dialogAnswer.paths = [root]
    dialogAnswer.canceled = false
    await call(new FakeContents(1), MANUSCRIPT_CHANNELS.pick)

    const later = new FakeContents(3)
    expect(await call(later, MANUSCRIPT_CHANNELS.openRecent, tempDir())).toBeNull()
    expect(await call(later, MANUSCRIPT_CHANNELS.openRecent, root)).toEqual({
      root,
      label: root.split(/[\\/]/).pop(),
    })
    expect(await call(later, MANUSCRIPT_CHANNELS.read, 'missing.md')).toBeNull()

    rmSync(root, { recursive: true, force: true })
    expect(await call(new FakeContents(4), MANUSCRIPT_CHANNELS.openRecent, root)).toBeNull()
  })

  it('keeps the ten newest folders, newest first, without repeats', async () => {
    const picked: string[] = []
    for (let i = 0; i < 12; i++) {
      const root = tempDir()
      picked.push(root)
      dialogAnswer.paths = [root]
      dialogAnswer.canceled = false
      await call(new FakeContents(10 + i), MANUSCRIPT_CHANNELS.pick)
    }
    dialogAnswer.paths = [picked[5]!]
    await call(new FakeContents(99), MANUSCRIPT_CHANNELS.pick)
    const recent = (await call(new FakeContents(100), MANUSCRIPT_CHANNELS.recent)) as string[]
    expect(recent).toHaveLength(10)
    expect(recent[0]).toBe(picked[5])
    expect(recent[1]).toBe(picked[11])
    expect(new Set(recent).size).toBe(10)
    expect(existsSync(join(userData, 'manuscripts.json'))).toBe(true)
  })
})

describe('opening a chapter in the tab', () => {
  async function pickedTab(): Promise<{ tab: FakeContents; root: string }> {
    const root = tempDir()
    dialogAnswer.paths = [root]
    dialogAnswer.canceled = false
    const tab = new FakeContents(1)
    await call(tab, MANUSCRIPT_CHANNELS.pick)
    return { tab, root }
  }

  it('points the tab at the chapter file and hands back its text', async () => {
    const { tab, root } = await pickedTab()
    await call(tab, MANUSCRIPT_CHANNELS.write, 'scenes/1장-a.md', '첫 장')
    expect(await call(tab, MANUSCRIPT_CHANNELS.openChapter, 'scenes/1장-a.md')).toEqual({
      path: join(root, 'scenes', '1장-a.md'),
      text: '첫 장',
    })
    expect(adopted).toEqual([{ id: 1, path: join(root, 'scenes', '1장-a.md') }])
  })

  it('creates a missing chapter file empty, so the editor can save it', async () => {
    const { tab, root } = await pickedTab()
    const opened = (await call(tab, MANUSCRIPT_CHANNELS.openChapter, 'scenes/새-b.md')) as {
      text: string
    }
    expect(opened.text).toBe('')
    expect(existsSync(join(root, 'scenes', '새-b.md'))).toBe(true)
  })

  it('opens only .md files inside the manuscript folder', async () => {
    const { tab } = await pickedTab()
    await expect(call(tab, MANUSCRIPT_CHANNELS.openChapter, '../x.md')).rejects.toThrow(/outside/)
    await expect(call(tab, MANUSCRIPT_CHANNELS.openChapter, 'wordpad.json')).rejects.toThrow(/\.md/)
    await expect(
      call(new FakeContents(5), MANUSCRIPT_CHANNELS.openChapter, 'scenes/a.md'),
    ).rejects.toThrow(/no manuscript/)
    expect(adopted).toEqual([])
  })
})

describe('letting go of a chapter', () => {
  it('releases the chapter the tab opened last, once', async () => {
    const root = tempDir()
    dialogAnswer.paths = [root]
    dialogAnswer.canceled = false
    const tab = new FakeContents(1)
    await call(tab, MANUSCRIPT_CHANNELS.pick)
    await call(tab, MANUSCRIPT_CHANNELS.openChapter, 'scenes/a.md')
    await call(tab, MANUSCRIPT_CHANNELS.releaseChapter)
    await call(tab, MANUSCRIPT_CHANNELS.releaseChapter)
    expect(released).toEqual([{ id: 1, path: join(root, 'scenes', 'a.md') }])
  })
})

describe('the chapter title on the tab', () => {
  it('names the tab after the chapter when it opens and when it is renamed', async () => {
    const titles: Array<{ id: number; path: string; title: string }> = []
    setManuscriptChapterHook((wc, path, title) => titles.push({ id: wc.id, path, title }))
    const root = tempDir()
    dialogAnswer.paths = [root]
    dialogAnswer.canceled = false
    const tab = new FakeContents(1)
    await call(tab, MANUSCRIPT_CHANNELS.pick)
    await call(tab, MANUSCRIPT_CHANNELS.openChapter, 'scenes/a.md', '  1장  ')
    await call(tab, MANUSCRIPT_CHANNELS.chapterTitle, '첫 만남')
    await call(tab, MANUSCRIPT_CHANNELS.chapterTitle, '   ')
    await call(tab, MANUSCRIPT_CHANNELS.openChapter, 'scenes/b.md')
    const a = join(root, 'scenes', 'a.md')
    expect(titles).toEqual([
      { id: 1, path: a, title: '1장' },
      { id: 1, path: a, title: '첫 만남' },
    ])
  })
})

describe('reopening the manuscript at launch', () => {
  const sessionPath = () => join(userData, 'session.json')
  async function opened(): Promise<{ tab: FakeContents; root: string }> {
    const root = tempDir()
    dialogAnswer.paths = [root]
    dialogAnswer.canceled = false
    const tab = new FakeContents(1)
    await call(tab, MANUSCRIPT_CHANNELS.pick)
    return { tab, root }
  }

  it('remembers the folder and chapter, and the saved-and-quit mark, merged', async () => {
    const { tab, root } = await opened()
    await call(tab, MANUSCRIPT_CHANNELS.session, { root, chapter: 'scenes/a.md', title: '1장' })
    await call(tab, MANUSCRIPT_CHANNELS.session, { startNew: true })
    expect(manuscriptToResume(sessionPath())).toEqual({
      root,
      chapter: 'scenes/a.md',
      title: '1장',
      startNew: true,
    })
    await call(tab, MANUSCRIPT_CHANNELS.session, { startNew: false })
    expect(manuscriptToResume(sessionPath())?.startNew).toBe(false)
  })

  it('forgets the session when the manuscript is closed, and ignores junk', async () => {
    const { tab, root } = await opened()
    await call(tab, MANUSCRIPT_CHANNELS.session, { root, chapter: 'scenes/a.md', title: '1장' })
    await call(tab, MANUSCRIPT_CHANNELS.session, null)
    expect(manuscriptToResume(sessionPath())).toBeNull()
    // a bad chapter is dropped; the folder open in the tab is what is remembered
    await call(tab, MANUSCRIPT_CHANNELS.session, { root: 5, chapter: '../x.md' })
    expect(manuscriptToResume(sessionPath())).toEqual({ root, startNew: false })
  })

  it('a session from a tab with no manuscript writes nothing', async () => {
    await call(new FakeContents(9), MANUSCRIPT_CHANNELS.session, { startNew: true })
    expect(manuscriptToResume(sessionPath())).toBeNull()
  })

  it('reopens nothing when the folder is gone', async () => {
    const { tab, root } = await opened()
    await call(tab, MANUSCRIPT_CHANNELS.session, { root, chapter: 'scenes/a.md', title: '1장' })
    rmSync(root, { recursive: true, force: true })
    expect(manuscriptToResume(sessionPath())).toBeNull()
  })

  it('hands the queued session to that tab once, with its folder granted', async () => {
    const { tab, root } = await opened()
    await call(tab, MANUSCRIPT_CHANNELS.session, { root, chapter: 'scenes/a.md', title: '1장' })
    const resume = manuscriptToResume(sessionPath())!
    const launched = new FakeContents(7)
    queueManuscriptResume(7, resume)
    expect(await call(new FakeContents(8), MANUSCRIPT_CHANNELS.resume)).toBeNull()
    expect(await call(launched, MANUSCRIPT_CHANNELS.resume)).toEqual({
      folder: { root, label: root.split(/[\\/]/).pop() },
      chapter: 'scenes/a.md',
      title: '1장',
      startNew: false,
    })
    expect(await call(launched, MANUSCRIPT_CHANNELS.resume)).toBeNull()
    await call(launched, MANUSCRIPT_CHANNELS.write, 'x.md', 'ok')
    expect(readFileSync(join(root, 'x.md'), 'utf8')).toBe('ok')
  })
})

describe('pictures of an open manuscript', () => {
  it('names the folders open in a tab, so their assets may be shown', async () => {
    const root = tempDir()
    dialogAnswer.paths = [root]
    dialogAnswer.canceled = false
    expect(manuscriptImageRoots()).not.toContain(root)
    await call(new FakeContents(31), MANUSCRIPT_CHANNELS.pick)
    expect(manuscriptImageRoots()).toContain(root)
  })
})

describe('remembering the session from two quick calls', () => {
  it('keeps both: the calls are written one after another', async () => {
    const root = tempDir()
    dialogAnswer.paths = [root]
    dialogAnswer.canceled = false
    const tab = new FakeContents(41)
    await call(tab, MANUSCRIPT_CHANNELS.pick)
    // the pane sends these together when it opens a manuscript
    await Promise.all([
      call(tab, MANUSCRIPT_CHANNELS.session, {}),
      call(tab, MANUSCRIPT_CHANNELS.session, { chapter: 'scenes/a.md', title: '1장' }),
      call(tab, MANUSCRIPT_CHANNELS.session, { startNew: false }),
    ])
    expect(manuscriptToResume(join(userData, 'session.json'))).toEqual({
      root,
      chapter: 'scenes/a.md',
      title: '1장',
      startNew: false,
    })
  })
})
