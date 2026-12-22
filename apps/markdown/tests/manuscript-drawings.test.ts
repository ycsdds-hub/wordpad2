// wordpad2 fork: saving a chapter drawing into the manuscript's assets/ and assets.json
import { describe, expect, it } from 'vitest'
import {
  ASSETS_FILE,
  MANIFEST_FILE,
  MemoryStore,
  allScenes,
  openOrCreateProject,
  parseAssets,
  snapshotPath,
} from '@wordpad2/manuscript'
import {
  listPictures,
  removePicture,
  saveDrawingFile,
  savePastedPicture,
} from '../src/renderer/manuscript/drawings'

const png = (n: number) => new Uint8Array([137, 80, 78, 71, n])

async function listOf(store: MemoryStore) {
  const parsed = parseAssets(await store.read(ASSETS_FILE))
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.list.assets
}

describe('the picture list', () => {
  async function pasted() {
    const store = new MemoryStore('t')
    const opened = await openOrCreateProject(store, 't')
    if (!opened.ok) throw new Error(opened.error)
    const scene = allScenes(opened.manifest.tree)[0]!
    const size = { width: 4, height: 3 }
    const drawing = await savePastedPicture(store, { bytes: png(1), kind: 'png' }, png(2), size)
    const [picture] = await listPictures(store)
    return { store, scene, drawing, file: picture!.file }
  }

  it('shows the pasted originals only, and deletes an unused one with its file', async () => {
    const { store, drawing, file } = await pasted()
    expect(file).not.toBe(drawing)
    expect(await removePicture(store, file, '')).toBeNull()
    expect(await listPictures(store)).toEqual([])
    expect((await listOf(store)).map((a) => a.file)).toEqual([drawing])
    expect(await store.readBytes(file)).toBeNull()
    expect(await store.readBytes(drawing)).toEqual(png(2))
  })

  it('keeps a picture a chapter, a merged picture, a snapshot or the open text names', async () => {
    const { store, scene, file } = await pasted()
    const kept = async (openText = '') => {
      const use = await removePicture(store, file, openText)
      expect(await store.readBytes(file)).toEqual(png(1))
      expect(await listPictures(store)).toHaveLength(1)
      return use
    }
    expect(await kept(`{"src":"${file}"}`)).toEqual({ chapters: 1, snapshots: 0 })
    await store.write(
      scene.file,
      `![x](assets/b.png "wp-layers assets/c.png@base ${file}@0,0,1,1")`,
    )
    expect(await kept()).toEqual({ chapters: 1, snapshots: 0 })
    await store.write(scene.file, '')
    await store.write(snapshotPath(scene.id), JSON.stringify({ text: `![x](${file})` }))
    expect(await kept()).toEqual({ chapters: 0, snapshots: 1 })
  })

  it('drawing over a pasted original makes a new drawing and leaves the original', async () => {
    const { store, file } = await pasted()
    const drawn = await saveDrawingFile(store, file, png(9), { width: 4, height: 3 })
    expect(drawn).not.toBe(file)
    expect(await store.readBytes(file)).toEqual(png(1))
    expect(await saveDrawingFile(store, drawn, png(8), { width: 4, height: 3 })).toBe(drawn)
  })

  it('deletes nothing when the manuscript outline cannot be read', async () => {
    const { store, file } = await pasted()
    await store.write(MANIFEST_FILE, '{')
    await expect(removePicture(store, file, '')).rejects.toThrow()
    expect(await store.readBytes(file)).toEqual(png(1))
  })
})

describe('saving a drawing', () => {
  it('a new drawing gets its own PNG and a "그림판 N" entry in assets.json', async () => {
    const store = new MemoryStore('t')
    const a = await saveDrawingFile(store, null, png(1), { width: 600, height: 320 })
    const b = await saveDrawingFile(store, null, png(2), { width: 10, height: 20 })
    expect(a).toMatch(/^assets\/[a-f0-9]{12}\.png$/)
    expect(b).not.toBe(a)
    expect(await store.readBytes(a)).toEqual(png(1))
    const list = await listOf(store)
    expect(list.map((x) => [x.name, x.file, x.width, x.height, x.kind])).toEqual([
      ['그림판 1', a, 600, 320, 'drawing'],
      ['그림판 2', b, 10, 20, 'drawing'],
    ])
  })

  it('saving again over a listed PNG writes the same file and its new size', async () => {
    const store = new MemoryStore('t')
    const a = await saveDrawingFile(store, null, png(1), { width: 600, height: 320 })
    expect(await saveDrawingFile(store, a, png(9), { width: 800, height: 400 })).toBe(a)
    expect(await store.readBytes(a)).toEqual(png(9))
    const list = await listOf(store)
    expect(list).toHaveLength(1)
    expect([list[0].width, list[0].height]).toEqual([800, 400])
  })

  it('a picture that is not a listed PNG is saved as a new drawing (the original stays)', async () => {
    const store = new MemoryStore('t')
    await store.writeBytes('assets/photo.jpg', png(5))
    const file = await saveDrawingFile(store, 'assets/photo.jpg', png(6), { width: 5, height: 5 })
    expect(file).not.toBe('assets/photo.jpg')
    expect(await store.readBytes('assets/photo.jpg')).toEqual(png(5))
  })

  it('quick saves one after another all land in the list', async () => {
    const store = new MemoryStore('t')
    const files = await Promise.all(
      [1, 2, 3].map((n) => saveDrawingFile(store, null, png(n), { width: n, height: n })),
    )
    expect((await listOf(store)).map((x) => x.file).sort()).toEqual([...files].sort())
  })

  it('a broken assets.json is not overwritten', async () => {
    const store = new MemoryStore('t')
    await store.write(ASSETS_FILE, '{ broken')
    await expect(saveDrawingFile(store, null, png(1), { width: 1, height: 1 })).rejects.toThrow(
      /assets\.json/,
    )
    expect(await store.read(ASSETS_FILE)).toBe('{ broken')
  })
})
