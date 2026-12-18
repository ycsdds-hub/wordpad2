// wordpad2 fork: saving a chapter drawing into the manuscript's assets/ and assets.json
import { describe, expect, it } from 'vitest'
import { ASSETS_FILE, MemoryStore, parseAssets } from '@wordpad2/manuscript'
import { saveDrawingFile } from '../src/renderer/manuscript/drawings'

const png = (n: number) => new Uint8Array([137, 80, 78, 71, n])

async function listOf(store: MemoryStore) {
  const parsed = parseAssets(await store.read(ASSETS_FILE))
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.list.assets
}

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
