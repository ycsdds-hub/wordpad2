// wordpad2 fork: a spreadsheet in the text as its picture
import { existsSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { ASSETS_FILE, MemoryStore, parseAssets } from '@wordpad2/manuscript'
import { changedSheetAttrs, newSheetAttrs } from '../src/renderer/calc/MarkdownSheetPicture'
import { saveDrawingFile, saveSheetFile } from '../src/renderer/manuscript/drawings'

it('sizes a chapter picture by its name and any other by its width', () => {
  const chapter = newSheetAttrs('a.png', '시트', 200, true)
  expect(chapter).toEqual({ src: 'a.png', alt: '시트|200' })
  expect(changedSheetAttrs({ ...chapter, width: null, height: null }, 'b.png', 1.5)).toEqual({
    src: 'b.png',
    alt: '시트|300',
    width: null,
    height: null,
  })
  const plain = newSheetAttrs('a.png', '시트', 200, false)
  expect(plain).toEqual({ src: 'a.png', alt: '시트', width: 200 })
  expect(changedSheetAttrs({ ...plain, height: 80 }, 'b.png', 0.5)).toEqual({
    src: 'b.png',
    alt: '시트',
    width: 100,
    height: null,
  })
})

it('stays as it is when a chapter picture is drawn on', async () => {
  const store = new MemoryStore('t')
  const size = { width: 4, height: 3 }
  const sheet = Uint8Array.of(1, 2, 3)
  const file = await saveSheetFile(store, sheet, size)
  const drawn = await saveDrawingFile(store, file, Uint8Array.of(9), size)
  expect(drawn).not.toBe(file)
  expect(await store.readBytes(file)).toEqual(sheet)
  const listed = parseAssets(await store.read(ASSETS_FILE))
  expect(listed.ok && listed.list.assets.map((a) => a.file)).toEqual([file, drawn])
})

it('keeps the file of a changed sheet for undo until the next start', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wp2-sheet-assets-'))
  const file = join(dir, 'a.md')
  await writeFile(file, '')
  // a workbook chunk, as sheet-picture.ts writes it
  const png = (book: number) =>
    Buffer.from([
      137,
      80,
      78,
      71,
      13,
      10,
      26,
      10,
      0,
      0,
      0,
      5,
      119,
      112,
      88,
      115,
      80,
      75,
      3,
      4,
      book,
      0,
      0,
      0,
      0,
    ])
  const load = () => import('../src/main/asset-lifecycle')
  const now = await load()
  const first = await now.writeImageIntoOwnedAssets(file, 'image.png', png(1))
  const plain = await now.writeImageIntoOwnedAssets(file, 'plain.png', Buffer.from('plain'))
  await now.reconcileOwnedAssets(file, [first, plain])
  const second = await now.writeImageIntoOwnedAssets(file, 'image.png', png(2))
  await now.reconcileOwnedAssets(file, [second])
  await now.reconcileOwnedAssets(file, [second])
  expect(existsSync(join(dir, first))).toBe(true)
  expect(existsSync(join(dir, plain))).toBe(false)

  vi.resetModules()
  await (await load()).reconcileOwnedAssets(file, [second])
  expect(existsSync(join(dir, first))).toBe(false)
  expect(existsSync(join(dir, second))).toBe(true)
})
