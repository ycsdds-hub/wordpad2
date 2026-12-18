// @vitest-environment node
/**
 * wordpad2: the manuscript folder on disk (wordpad.json + scenes/*.md). Paths
 * come from the renderer, so every one is checked to stay inside the folder;
 * writes go to a temporary file first so a crash never leaves half a chapter.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  MANIFEST_FILE,
  openOrCreateProject,
  parseManifest,
  serializeManifest,
  type Manifest,
} from '@wordpad2/manuscript'
import { folderStore, renameRetrying, resolveInside } from '../src/main/manuscript-fs'

const roots: string[] = []
function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'wordpad2-ms-'))
  roots.push(root)
  return root
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('resolveInside', () => {
  const root = join(tmpdir(), 'ms-root')

  it('takes plain relative paths inside the folder', () => {
    expect(resolveInside(root, 'wordpad.json')).toBe(join(root, 'wordpad.json'))
    expect(resolveInside(root, 'scenes/1장-abc.md')).toBe(join(root, 'scenes', '1장-abc.md'))
    expect(resolveInside(root, 'scenes\\a.md')).toBe(join(root, 'scenes', 'a.md'))
  })

  it('refuses anything that could leave the folder or is not a plain path', () => {
    for (const bad of [
      '',
      '..',
      '../x.md',
      'scenes/../../x.md',
      'scenes\\..\\..\\x.md',
      './a.md',
      'scenes//a.md',
      'scenes/',
      '/etc/passwd',
      '\\\\server\\share\\x',
      'C:\\Windows\\x',
      'c:x',
      'a\0b',
    ]) {
      expect(resolveInside(root, bad), JSON.stringify(bad)).toBeNull()
    }
    expect(resolveInside(root, 42 as unknown as string)).toBeNull()
  })
})

describe('folderStore', () => {
  it('reads null for a missing file and round-trips Korean text', async () => {
    const root = tempRoot()
    const store = folderStore(root)
    expect(await store.read('scenes/없음.md')).toBeNull()
    await store.write('scenes/1장-x.md', '첫 문장.\n\n둘째 문단 ==형광==')
    expect(await store.read('scenes/1장-x.md')).toBe('첫 문장.\n\n둘째 문단 ==형광==')
    expect(readFileSync(join(root, 'scenes', '1장-x.md'), 'utf8')).toBe(
      '첫 문장.\n\n둘째 문단 ==형광==',
    )
  })

  it('replaces a file whole and leaves no temporary file behind', async () => {
    const root = tempRoot()
    const store = folderStore(root)
    await store.write('wordpad.json', 'old')
    await store.write('wordpad.json', 'new')
    expect(await store.read('wordpad.json')).toBe('new')
    expect(readdirSync(root)).toEqual(['wordpad.json'])
  })

  it('removes a file, and removing a missing one is fine', async () => {
    const root = tempRoot()
    const store = folderStore(root)
    await store.write('scenes/a.md', 'x')
    await store.remove('scenes/a.md')
    await store.remove('scenes/a.md')
    expect(await store.read('scenes/a.md')).toBeNull()
  })

  it('round-trips bytes', async () => {
    const store = folderStore(tempRoot())
    expect(await store.readBytes('assets/a.png')).toBeNull()
    await store.writeBytes('assets/a.png', new Uint8Array([137, 80, 78, 71]))
    expect(Array.from((await store.readBytes('assets/a.png'))!)).toEqual([137, 80, 78, 71])
  })

  it('refuses a path outside the folder', async () => {
    const store = folderStore(tempRoot())
    await expect(store.write('../escape.md', 'x')).rejects.toThrow(/outside/)
    await expect(store.read('../escape.md')).rejects.toThrow(/outside/)
  })

  it('names itself after the folder', () => {
    const root = tempRoot()
    expect(folderStore(root).label).toBe(root.split(/[\\/]/).pop())
  })
})

describe('a manuscript folder', () => {
  it('starts an empty folder as a new manuscript with 1부/1장, as wordpad does', async () => {
    const root = tempRoot()
    const result = await openOrCreateProject(folderStore(root), '내 원고')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.created).toBe(true)
    const manifest = parseManifest(readFileSync(join(root, MANIFEST_FILE), 'utf8'))
    expect(manifest.ok).toBe(true)
    const part = result.manifest.tree[0]!
    expect(part.kind).toBe('folder')
    expect(part.title).toBe('1부')
  })

  it('opens a manuscript written by the old wordpad app unchanged', async () => {
    const root = tempRoot()
    const manifest: Manifest = {
      format: 'wordpad/1',
      title: '소설',
      tree: [
        {
          kind: 'folder',
          id: 'p1' as never,
          title: '1부',
          children: [
            {
              kind: 'scene',
              id: 's1' as never,
              title: '1장',
              file: 'scenes/1장-s1.md' as never,
              synopsis: '시작',
            },
          ],
        },
      ],
    }
    const text = serializeManifest(manifest)
    writeFileSync(join(root, MANIFEST_FILE), text)
    mkdirSync(join(root, 'scenes'))
    writeFileSync(join(root, 'scenes', '1장-s1.md'), '옛 글')
    const store = folderStore(root)
    const result = await openOrCreateProject(store, 'ignored')
    expect(result.ok && result.created).toBe(false)
    expect(result.ok && result.manifest.title).toBe('소설')
    expect(await store.read('scenes/1장-s1.md')).toBe('옛 글')
    // opening does not rewrite the file
    expect(readFileSync(join(root, MANIFEST_FILE), 'utf8')).toBe(text)
  })
})

describe('renameRetrying (Windows: the target open in another program for a moment)', () => {
  const fail = (code: string) => Object.assign(new Error(code), { code })

  it('tries again while the file is busy, then succeeds', async () => {
    let calls = 0
    await renameRetrying(
      'a.tmp',
      'a',
      async () => {
        calls++
        if (calls < 3) throw fail(calls === 1 ? 'EPERM' : 'EBUSY')
      },
      1,
    )
    expect(calls).toBe(3)
  })

  it('gives up after a while, and does not retry other errors', async () => {
    let calls = 0
    await expect(
      renameRetrying(
        'a.tmp',
        'a',
        async () => {
          calls++
          throw fail('EACCES')
        },
        1,
      ),
    ).rejects.toThrow('EACCES')
    expect(calls).toBeGreaterThan(3)
    calls = 0
    await expect(
      renameRetrying(
        'a.tmp',
        'a',
        async () => {
          calls++
          throw fail('ENOENT')
        },
        1,
      ),
    ).rejects.toThrow('ENOENT')
    expect(calls).toBe(1)
  })
})
