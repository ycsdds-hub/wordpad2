import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AutoSaver, type SaveStatus } from '../src/autosave'
import { MANIFEST_FILE, parseManifest, serializeManifest } from '../src/manifest'
import { MemoryStore, openOrCreateProject } from '../src/store'


describe('manifest', () => {
  const good = {
    format: 'wordpad/1',
    title: '원고',
    tree: [
      {
        kind: 'folder',
        id: 'f1',
        title: '1장',
        children: [{ kind: 'scene', id: 's1', title: '가', file: 'scenes/가.md' }],
      },
    ],
  }
  it('읽고 다시 쓰면 같다', () => {
    const r = parseManifest(JSON.stringify(good))
    expect(r.ok).toBe(true)
    if (r.ok) expect(JSON.parse(serializeManifest(r.manifest))).toEqual(good)
  })
  it('잘못된 파일은 이유와 함께 거부한다', () => {
    const cases: [unknown, RegExp][] = [
      [{ ...good, format: 'wordpad/9' }, /format/],
      [{ ...good, tree: [{ kind: 'scene', id: 's1', title: '가', file: '../x.md' }] }, /장면 경로/],
      [{ ...good, tree: [{ kind: 'scene', id: 's 1', title: '가', file: 'scenes/a.md' }] }, /id/],
      [
        {
          ...good,
          tree: [
            { kind: 'scene', id: 's1', title: '가', file: 'scenes/a.md' },
            { kind: 'scene', id: 's1', title: '나', file: 'scenes/b.md' },
          ],
        },
        /id 중복/,
      ],
      [
        {
          ...good,
          tree: [
            { kind: 'scene', id: 's1', title: '가', file: 'scenes/a.md' },
            { kind: 'scene', id: 's2', title: '나', file: 'scenes/a.md' },
          ],
        },
        /파일 중복/,
      ],
    ]
    for (const [input, re] of cases) {
      const r = parseManifest(JSON.stringify(input))
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error).toMatch(re)
    }
    expect(parseManifest('{').ok).toBe(false)
  })
})

describe('openOrCreateProject', () => {
  it('빈 폴더면 1부 안에 1장 하나로 새 프로젝트를 만들고, 다시 열면 같은 구조', async () => {
    const store = new MemoryStore()
    const first = await openOrCreateProject(store, '새 원고')
    expect(first.ok && first.created).toBe(true)
    expect(
      first.ok &&
        first.manifest.tree.map((n) => [
          n.title,
          n.kind === 'folder' ? n.children.map((c) => c.title) : [],
        ]),
    ).toEqual([['1부', ['1장']]])
    expect([...store.files.keys()].sort()[0]).toMatch(/^scenes\/1장-[0-9a-f]{12}\.md$/)
    const again = await openOrCreateProject(store, '무시됨')
    expect(again.ok && !again.created && again.manifest).toEqual(first.ok && first.manifest)
  })
  it('망가진 wordpad.json은 덮어쓰지 않고 오류를 낸다', async () => {
    const store = new MemoryStore()
    await store.write(MANIFEST_FILE, '{ broken')
    const r = await openOrCreateProject(store, 'x')
    expect(r.ok).toBe(false)
    expect(await store.read(MANIFEST_FILE)).toBe('{ broken')
  })
})

describe('AutoSaver', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const setup = (o: { composing?: () => boolean; write?: (t: string) => Promise<void> } = {}) => {
    let text = ''
    const writes: string[] = []
    const statuses: SaveStatus['kind'][] = []
    const saver = new AutoSaver({
      delayMs: 100,
      initial: '',
      read: () => text,
      write:
        o.write ??
        (async (t) => {
          writes.push(t)
        }),
      isComposing: o.composing,
      onStatus: (s) => statuses.push(s.kind),
    })
    return { saver, writes, statuses, edit: (t: string) => ((text = t), saver.markDirty()) }
  }

  it('마지막 변경 뒤 한 번만 저장한다', async () => {
    const { writes, edit } = setup()
    edit('가')
    await vi.advanceTimersByTimeAsync(50)
    edit('가나')
    await vi.advanceTimersByTimeAsync(50)
    expect(writes).toEqual([])
    await vi.advanceTimersByTimeAsync(60)
    expect(writes).toEqual(['가나'])
  })

  it('IME 조합 중에는 미루고, 조합이 끝난 내용을 저장한다', async () => {
    let composing = true
    const { writes, edit } = setup({ composing: () => composing })
    edit('ㅎ')
    await vi.advanceTimersByTimeAsync(500)
    expect(writes).toEqual([])
    edit('한')
    composing = false
    await vi.advanceTimersByTimeAsync(110)
    expect(writes).toEqual(['한'])
  })

  it('저장 중에 바뀌면 끝난 뒤 한 번 더 저장한다', async () => {
    let release!: () => void
    const writes: string[] = []
    const { saver, edit } = setup({
      write: (t) =>
        new Promise<void>((r) => {
          writes.push(t)
          release = r
        }),
    })
    edit('1')
    await vi.advanceTimersByTimeAsync(110)
    expect(saver.current.kind).toBe('saving')
    edit('12')
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(writes).toEqual(['1', '12'])
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(saver.current.kind).toBe('clean')
  })

  it('flush는 기다리지 않고 바로 저장하고, 실패하면 error 상태로 남아 다시 시도한다', async () => {
    let fail = true
    const writes: string[] = []
    const { saver, edit } = setup({
      write: async (t) => {
        if (fail) throw new Error('디스크 꽉 참')
        writes.push(t)
      },
    })
    edit('x')
    await saver.flush()
    expect(saver.current).toEqual({ kind: 'error', message: 'Error: 디스크 꽉 참' })
    fail = false
    await saver.flush()
    expect(writes).toEqual(['x'])
    expect(saver.current.kind).toBe('clean')
  })

  it('flush는 저장이 끝났으면 true, 실패했으면 false를 돌려준다', async () => {
    let fail = true
    const { saver, edit } = setup({
      write: async () => {
        if (fail) throw new Error('잠김')
      },
    })
    edit('x')
    expect(await saver.flush()).toBe(false)
    fail = false
    expect(await saver.flush()).toBe(true)
  })

  it('flush는 저장 중 바뀐 내용의 다음 저장까지 기다린다', async () => {
    const releases: (() => void)[] = []
    const writes: string[] = []
    const { saver, edit } = setup({
      write: (t) =>
        new Promise<void>((r) => {
          writes.push(t)
          releases.push(r)
        }),
    })
    edit('1')
    await vi.advanceTimersByTimeAsync(110)
    edit('12')
    let done = false
    const p = saver.flush().then(() => (done = true))
    releases[0]?.()
    await vi.advanceTimersByTimeAsync(0)
    expect(writes).toEqual(['1', '12'])
    expect(done).toBe(false)
    releases[1]?.()
    await p
    expect(saver.current.kind).toBe('clean')
  })

  it('dispose 뒤에는 쓰지 않는다 (지운 장면)', async () => {
    const { saver, writes, edit } = setup()
    edit('x')
    saver.dispose()
    await saver.flush()
    await vi.advanceTimersByTimeAsync(500)
    expect(writes).toEqual([])
  })

  it('내용이 디스크와 같으면 쓰지 않는다', async () => {
    const { saver, writes, edit } = setup()
    edit('')
    await saver.flush()
    expect(writes).toEqual([])
  })
})
