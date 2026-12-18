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
import { registerManuscriptIpc } from '../src/main/manuscript-main'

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
const call = (sender: FakeContents, channel: string, ...args: unknown[]) =>
  handlers.get(channel)!({ sender }, ...args)

beforeEach(() => {
  handlers.clear()
  userData = tempDir()
  dialogAnswer.paths = []
  dialogAnswer.canceled = true
  registerManuscriptIpc({ recentFile: () => join(userData, 'manuscripts.json') })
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
