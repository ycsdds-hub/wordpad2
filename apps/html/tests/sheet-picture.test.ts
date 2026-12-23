// wordpad2 fork: a spreadsheet in a page as its picture
import { existsSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { changedSheetOps, sourceImage } from '../src/renderer/calc/HtmlSheetPicture'
import { applyPatches } from '../src/renderer/document/patch'
import { compileOps } from '../src/renderer/document/ops'
import { buildParseMap } from '../src/renderer/document/parse-map'

const changed = (tag: string) => {
  const text = `<!doctype html><html><body>${tag}</body></html>`
  const map = buildParseMap(text, 1)
  const { sid } = map.elements.find((e) => e.tag === 'img')!
  const ops = changedSheetOps(sourceImage(text, map, sid)!, sid, 'assets/new.png', 1.5)
  const { patches, errors } = compileOps(text, map, ops)
  expect(errors).toEqual([])
  return /<img[^>]*>/.exec(applyPatches(text, patches))![0]
}

it('puts the changed file in at the scale the old one stood at', () => {
  expect(changed('<img src="a.png" alt="시트" style="width: 200px; max-width: 100%;">')).toBe(
    '<img src="assets/new.png" alt="시트" style="width: 300px; max-width: 100%;">',
  )
  // the height follows the new picture
  expect(changed('<img src="a.png" width="100" height="40">')).toBe(
    '<img src="assets/new.png" width="150">',
  )
  // a width relative to the page stays
  expect(changed('<img src="a.png" style="width: 50%; height: 40px;">')).toBe(
    '<img src="assets/new.png" style="width: 50%;">',
  )
})

it('keeps the file of a changed sheet for undo until the next start', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wp2-sheet-assets-'))
  const file = join(dir, 'a.html')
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
