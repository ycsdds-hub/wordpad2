// @vitest-environment node
/**
 * wordpad2: the screen side of a manuscript (renderer/manuscript/session.ts).
 * Adding, renaming and removing parts and chapters keeps wordpad.json and the
 * chapter files in step, the same way the old wordpad app did.
 */
import { describe, expect, it } from 'vitest'
import {
  MANIFEST_FILE,
  MemoryStore,
  allScenes,
  parseManifest,
  snapshotPath,
  type Manifest,
  type NodeId,
} from '@wordpad2/manuscript'
import {
  addChapter,
  addPart,
  moveItem,
  openManuscript,
  removeItem,
  renameItem,
  stepTarget,
  manifestQueue,
  storeFromBridge,
} from '../src/renderer/manuscript/session'
import type { ManuscriptBridge } from '../src/shared/manuscript-ipc'

function memoryBridge(store = new MemoryStore('원고')): ManuscriptBridge {
  return {
    pick: async () => null,
    openRecent: async () => null,
    recent: async () => [],
    read: (p) => store.read(p),
    write: (p, t) => store.write(p, t),
    remove: (p) => store.remove(p),
    readBytes: (p) => store.readBytes(p),
    writeBytes: (p, b) => store.writeBytes(p, b),
    chapterTitle: async () => {},
    openChapter: async (p) => ({ path: `/root/${p}`, text: (await store.read(p)) ?? '' }),
  }
}

async function fresh(): Promise<{ store: MemoryStore; manifest: Manifest }> {
  const store = new MemoryStore('원고')
  const opened = await openManuscript(storeFromBridge(memoryBridge(store), '원고'))
  if (!opened.ok) throw new Error(opened.error)
  return { store, manifest: opened.manifest }
}

const onDisk = (store: MemoryStore): Manifest => {
  const parsed = parseManifest(store.files.get(MANIFEST_FILE)!)
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.manifest
}

describe('openManuscript', () => {
  it('starts an empty folder with 1부 / 1장 named after the folder', async () => {
    const { store, manifest } = await fresh()
    expect(manifest.title).toBe('원고')
    expect(manifest.tree.map((n) => n.title)).toEqual(['1부'])
    expect(allScenes(manifest.tree).map((s) => s.title)).toEqual(['1장'])
    expect(store.files.has(allScenes(manifest.tree)[0]!.file)).toBe(true)
  })

  it('reports a broken wordpad.json instead of replacing it', async () => {
    const store = new MemoryStore('원고')
    await store.write(MANIFEST_FILE, '{ not json')
    const opened = await openManuscript(storeFromBridge(memoryBridge(store), '원고'))
    expect(opened.ok).toBe(false)
    expect(store.files.get(MANIFEST_FILE)).toBe('{ not json')
  })
})

describe('changing the outline', () => {
  it('adds the next chapter after the selected chapter and writes its empty file', async () => {
    const { store, manifest } = await fresh()
    const first = allScenes(manifest.tree)[0]!
    const { manifest: next, scene } = await addChapter(store, manifest, first.id)
    expect(scene.title).toBe('2장')
    expect(allScenes(next.tree).map((s) => s.title)).toEqual(['1장', '2장'])
    expect(store.files.get(scene.file)).toBe('')
    expect(onDisk(store)).toEqual(next)
  })

  it('adds a chapter inside a selected part, and into the last part when nothing is selected', async () => {
    const { store, manifest } = await fresh()
    const withPart = await addPart(store, manifest)
    expect(withPart.tree.map((n) => n.title)).toEqual(['1부', '2부'])
    const part2 = withPart.tree[1]!
    const inPart = await addChapter(store, withPart, part2.id)
    expect(part2.kind === 'folder' && inPart.manifest.tree[1]!.kind === 'folder').toBe(true)
    const second = inPart.manifest.tree[1]!
    expect(second.kind === 'folder' ? second.children.map((c) => c.title) : []).toEqual(['2장'])
    const noSelection = await addChapter(store, inPart.manifest, null)
    const last = noSelection.manifest.tree[1]!
    expect(last.kind === 'folder' ? last.children.map((c) => c.title) : []).toEqual(['2장', '3장'])
  })

  it('renames, ignoring blank names', async () => {
    const { store, manifest } = await fresh()
    const part = manifest.tree[0]!
    const renamed = await renameItem(store, manifest, part.id, '  시작  ')
    expect(renamed.tree[0]!.title).toBe('시작')
    expect(onDisk(store).tree[0]!.title).toBe('시작')
    expect(await renameItem(store, renamed, part.id, '   ')).toBe(renamed)
  })

  it('removes a part with its chapter files and snapshots, after saving the outline', async () => {
    const { store, manifest } = await fresh()
    const scene = allScenes(manifest.tree)[0]!
    await store.write(snapshotPath(scene.id), '[]')
    const order: string[] = []
    const watching = new Proxy(store, {
      get(target, key, receiver) {
        const value = Reflect.get(target, key, receiver) as unknown
        if ((key === 'write' || key === 'remove') && typeof value === 'function') {
          return (path: string, ...rest: unknown[]) => {
            order.push(`${String(key)} ${path}`)
            return (value as (...a: unknown[]) => unknown).call(target, path, ...rest)
          }
        }
        return value
      },
    })
    const result = await removeItem(watching, manifest, manifest.tree[0]!.id)
    expect(result.manifest.tree).toEqual([])
    expect(result.failed).toEqual([])
    expect(store.files.has(scene.file)).toBe(false)
    expect(store.files.has(snapshotPath(scene.id))).toBe(false)
    expect(order[0]).toBe(`write ${MANIFEST_FILE}`)
  })

  it('leaves the files alone when the outline cannot be saved', async () => {
    const { store, manifest } = await fresh()
    const scene = allScenes(manifest.tree)[0]!
    const failing = Object.assign(Object.create(store) as MemoryStore, {
      write: async () => {
        throw new Error('disk full')
      },
    })
    await expect(removeItem(failing, manifest, scene.id)).rejects.toThrow(/disk full/)
    expect(store.files.has(scene.file)).toBe(true)
  })

  it('ignores an id that is not in the outline', async () => {
    const { store, manifest } = await fresh()
    const result = await removeItem(store, manifest, 'nope' as NodeId)
    expect(result.manifest).toBe(manifest)
  })
})

describe('moving', () => {
  const titles = (m: Manifest) =>
    m.tree.map((n) =>
      n.kind === 'folder' ? `${n.title}[${n.children.map((c) => c.title).join(',')}]` : n.title,
    )

  async function twoParts(): Promise<{ store: MemoryStore; manifest: Manifest }> {
    const { store, manifest } = await fresh()
    let m = await addPart(store, manifest)
    m = (await addChapter(store, m, m.tree[0]!.id)).manifest
    m = (await addChapter(store, m, m.tree[1]!.id)).manifest
    return { store, manifest: m }
  }

  it('drops a chapter into another part and writes wordpad.json', async () => {
    const { store, manifest } = await twoParts()
    expect(titles(manifest)).toEqual(['1부[1장,2장]', '2부[3장]'])
    const ch2 = allScenes(manifest.tree).find((s) => s.title === '2장')!
    const moved = await moveItem(store, manifest, ch2.id, {
      kind: 'inside',
      id: manifest.tree[1]!.id,
    })
    expect(titles(moved)).toEqual(['1부[1장]', '2부[3장,2장]'])
    expect(onDisk(store)).toEqual(moved)
  })

  it('ignores a move into itself without writing', async () => {
    const { store, manifest } = await twoParts()
    const part = manifest.tree[0]!
    const before = store.files.get(MANIFEST_FILE)
    const ch1 = allScenes(manifest.tree)[0]!
    expect(await moveItem(store, manifest, part.id, { kind: 'inside', id: part.id })).toBe(manifest)
    expect(await moveItem(store, manifest, part.id, { kind: 'before', id: ch1.id })).toBe(manifest)
    expect(store.files.get(MANIFEST_FILE)).toBe(before)
  })

  it('steps with Alt+Up / Alt+Down, crossing into the next part at the edge', async () => {
    const { manifest } = await twoParts()
    const [ch1, ch2, ch3] = allScenes(manifest.tree)
    const [p1, p2] = manifest.tree
    expect(stepTarget(manifest.tree, ch1!.id, 'down')).toEqual({ kind: 'after', id: ch2!.id })
    expect(stepTarget(manifest.tree, ch2!.id, 'down')).toEqual({ kind: 'after', id: p1!.id })
    expect(stepTarget(manifest.tree, ch3!.id, 'up')).toEqual({ kind: 'before', id: p2!.id })
    expect(stepTarget(manifest.tree, p1!.id, 'up')).toBeNull()
    expect(stepTarget(manifest.tree, p2!.id, 'up')).toEqual({ kind: 'before', id: p1!.id })
    expect(stepTarget(manifest.tree, 'nope' as NodeId, 'up')).toBeNull()
  })
})

describe('manifest changes in a row', () => {
  it('run one after another, each on the one before, so none is lost', async () => {
    let m = { tree: [] as string[] } as unknown as Manifest
    const errors: unknown[] = []
    const change = manifestQueue(
      () => m,
      (next) => {
        m = next
      },
      (e) => errors.push(e),
    )
    const add = (name: string, ms: number) => (cur: Manifest) =>
      new Promise<Manifest>((done) =>
        setTimeout(
          () =>
            done({
              ...cur,
              tree: [...(cur.tree as unknown as string[]), name],
            } as unknown as Manifest),
          ms,
        ),
      )
    const a = change(add('chapter', 30))
    const b = change(add('part', 0))
    expect(await Promise.all([a, b])).toEqual([true, true])
    expect(m.tree).toEqual(['chapter', 'part'])
    // a failure is reported and the next change still runs
    const bad = change(async () => {
      throw new Error('disk full')
    })
    const after = change(add('later', 0))
    expect(await bad).toBe(false)
    expect(await after).toBe(true)
    expect(errors).toHaveLength(1)
    expect(m.tree).toEqual(['chapter', 'part', 'later'])
  })
})
