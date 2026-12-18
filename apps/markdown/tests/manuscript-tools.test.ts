// @vitest-environment node
/**
 * wordpad2: corkboard, snapshots and goals over a manuscript folder
 * (renderer/manuscript/tools.ts). Snapshots use the old wordpad app's file
 * (snapshots/<chapter id>.json), so both apps share them.
 */
import { describe, expect, it } from 'vitest'
import {
  MANIFEST_FILE,
  MemoryStore,
  allScenes,
  openOrCreateProject,
  parseManifest,
  parseSnapshots,
  snapshotPath,
  type Manifest,
} from '@wordpad2/manuscript'
import {
  chapterCounts,
  deleteSnapshot,
  loadSnapshots,
  plainText,
  restoreSnapshot,
  setChapterTarget,
  setManuscriptTarget,
  setSynopsis,
  takeSnapshot,
} from '../src/renderer/manuscript/tools'

async function fresh(): Promise<{ store: MemoryStore; manifest: Manifest }> {
  const store = new MemoryStore('원고')
  const opened = await openOrCreateProject(store, '원고')
  if (!opened.ok) throw new Error(opened.error)
  return { store, manifest: opened.manifest }
}

const onDisk = (store: MemoryStore): Manifest => {
  const parsed = parseManifest(store.files.get(MANIFEST_FILE)!)
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.manifest
}

describe('plainText', () => {
  it('counts the words a reader sees, not the markdown marks', () => {
    expect(plainText('# 제목\n\n**굵은** 글과 _기울임_ 글.\n\n&nbsp;\n')).toBe(
      '제목\n\n굵은 글과 기울임 글.',
    )
    expect(plainText('그림 ![그림판|446|with-text](assets/a.png) 뒤')).toBe('그림  뒤')
    expect(plainText('<span style="color:red">빨강</span> [링크](http://x)')).toBe('빨강 링크')
    expect(plainText('- 하나\n- 둘\n> 인용')).toBe('하나\n둘\n인용')
  })
})

describe('chapterCounts', () => {
  it('reads every chapter file; a missing file counts as empty', async () => {
    const { store, manifest } = await fresh()
    const scene = allScenes(manifest.tree)[0]!
    await store.write(scene.file, '가나다 라마')
    const counts = await chapterCounts(store, manifest)
    expect(counts.get(scene.id)).toEqual({ chars: 6, noSpace: 5 })
    store.files.delete(scene.file)
    expect((await chapterCounts(store, manifest)).get(scene.id)).toEqual({ chars: 0, noSpace: 0 })
  })
})

describe('synopsis and goals', () => {
  it('writes the synopsis and targets to wordpad.json, and clears them when empty', async () => {
    const { store, manifest } = await fresh()
    const scene = allScenes(manifest.tree)[0]!
    let m = await setSynopsis(store, manifest, scene.id, '  주인공이 떠난다  ')
    expect(allScenes(onDisk(store).tree)[0]!.synopsis).toBe('주인공이 떠난다')
    m = await setChapterTarget(store, m, scene.id, 3000)
    m = await setManuscriptTarget(store, m, 80000)
    expect(onDisk(store).target).toBe(80000)
    expect(allScenes(onDisk(store).tree)[0]!.target).toBe(3000)
    m = await setSynopsis(store, m, scene.id, '')
    m = await setChapterTarget(store, m, scene.id, null)
    await setManuscriptTarget(store, m, 0)
    const saved = onDisk(store)
    expect('target' in saved).toBe(false)
    expect('synopsis' in allScenes(saved.tree)[0]!).toBe(false)
    expect('target' in allScenes(saved.tree)[0]!).toBe(false)
  })
})

describe('snapshots', () => {
  it('takes, lists newest first, and deletes', async () => {
    const { store, manifest } = await fresh()
    const scene = allScenes(manifest.tree)[0]!
    await store.write(scene.file, '첫 판')
    await takeSnapshot(store, scene, '처음')
    await store.write(scene.file, '둘째 판')
    const items = await takeSnapshot(store, scene, '')
    expect(items.map((s) => s.text)).toEqual(['둘째 판', '첫 판'])
    expect(items[1]!.name).toBe('처음')
    const parsed = parseSnapshots(store.files.get(snapshotPath(scene.id))!)
    expect(parsed.ok && parsed.items.length).toBe(2)
    const left = await deleteSnapshot(store, scene, items[0]!.id)
    expect(left.map((s) => s.text)).toEqual(['첫 판'])
    expect(await loadSnapshots(store, scene)).toEqual(left)
  })

  it('restores a snapshot, keeping the text it replaces as an automatic snapshot', async () => {
    const { store, manifest } = await fresh()
    const scene = allScenes(manifest.tree)[0]!
    await store.write(scene.file, '옛 글')
    const [old] = await takeSnapshot(store, scene, '옛')
    await store.write(scene.file, '지금 글')
    const items = await restoreSnapshot(store, scene, old!)
    expect(store.files.get(scene.file)).toBe('옛 글')
    expect(items[0]!.auto).toBe(true)
    expect(items[0]!.text).toBe('지금 글')
  })

  it('reports a broken snapshot file instead of overwriting it', async () => {
    const { store, manifest } = await fresh()
    const scene = allScenes(manifest.tree)[0]!
    await store.write(snapshotPath(scene.id), 'not json')
    await expect(loadSnapshots(store, scene)).rejects.toThrow()
    await expect(takeSnapshot(store, scene, 'x')).rejects.toThrow()
    expect(store.files.get(snapshotPath(scene.id))).toBe('not json')
  })
})
