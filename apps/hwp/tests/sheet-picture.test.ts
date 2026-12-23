// wordpad2 fork: a spreadsheet put in a Hangul document as a picture, on the real engine
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import init, { HwpDocument } from '@rhwp/core'
import { beforeAll, expect, it } from 'vitest'
import { workbookOf } from '../../../packages/electron-utils/src/sheet-picture'
import {
  readSheetPicture,
  writeSheetPicture,
  type SheetPictureRef,
} from '../studio-plugin/sheet-picture.mjs'

const require = createRequire(import.meta.url)
beforeAll(async () => {
  const wasm = join(dirname(require.resolve('@rhwp/core')), 'rhwp_bg.wasm')
  await init({ module_or_path: readFileSync(wasm) })
})

const chunk = (type: string, data: number[]) => {
  const head = Buffer.alloc(4)
  head.writeUInt32BE(data.length)
  // the CRC is not read here
  return [...head, ...Buffer.from(type), ...data, 0, 0, 0, 0]
}
/** a PNG's shell, of that size in pixels */
const png = (width: number, height: number, workbook?: number[]) => {
  const size = Buffer.alloc(8)
  size.writeUInt32BE(width)
  size.writeUInt32BE(height, 4)
  return Uint8Array.from([
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...chunk('IHDR', [...size, 8, 6, 0, 0, 0]),
    ...(workbook ? chunk('wpXs', workbook) : []),
    ...chunk('IEND', []),
  ])
}

const textWidth = 42000
function put(bytes: Uint8Array, width: number, height: number) {
  const doc = HwpDocument.createEmpty()
  doc.createBlankDocument()
  const at = { sec: 0, para: 0, offset: 0, after: false }
  const place = { at, picture: null, source: null }
  writeSheetPicture(doc, { ...place, bytes, width, height, textWidth })
  return doc
}
function find(doc: HwpDocument): { picture: SheetPictureRef; bytes: Uint8Array } {
  for (let control = 0; control < 6; control++) {
    const picture = { sec: 0, para: 0, control, cellPath: [] }
    const bytes = readSheetPicture(doc, picture)
    if (bytes) return { picture, bytes }
  }
  throw new Error('no sheet picture')
}
const props = (doc: HwpDocument, { control }: SheetPictureRef) =>
  JSON.parse(doc.getPictureProperties(0, 0, control))

it('stands in the text at its size and keeps its workbook in both formats', () => {
  const doc = put(png(400, 200, [1, 2, 3]), 200, 100)
  expect(props(doc, find(doc).picture)).toMatchObject({
    width: 15000,
    height: 7500,
    treatAsChar: true,
  })
  for (const saved of [doc.exportHwp(), doc.exportHwpx()])
    expect([...workbookOf(find(new HwpDocument(saved)).bytes)!]).toEqual([1, 2, 3])
})

it('is no wider than the text', () => {
  const doc = put(png(4000, 1000, [1]), 2000, 500)
  expect(props(doc, find(doc).picture)).toMatchObject({ width: textWidth, height: 10500 })
})

it('is replaced in its place at the scale it has there', () => {
  const doc = put(png(400, 200, [1]), 200, 100)
  const { picture, bytes: source } = find(doc)
  doc.setPictureProperties(0, 0, picture.control, JSON.stringify({ width: 7500, height: 3750 }))
  const next = { bytes: png(400, 400, [9, 9]), width: 200, height: 200, textWidth }
  writeSheetPicture(doc, { at: null, picture, source, ...next })
  const now = find(doc)
  expect([...workbookOf(now.bytes)!]).toEqual([9, 9])
  expect(props(doc, now.picture)).toMatchObject({ width: 7500, height: 7500, treatAsChar: true })
  // changed since it was read
  expect(() => writeSheetPicture(doc, { at: null, picture, source, ...next })).toThrow()
})

it('goes below the table the caret is in', () => {
  const doc = HwpDocument.createEmpty()
  doc.createBlankDocument()
  doc.createTable(0, 0, 0, 2, 2)
  const at = { sec: 0, para: 0, offset: 0, after: true }
  const place = { at, picture: null, source: null }
  writeSheetPicture(doc, { ...place, bytes: png(20, 20, [7]), width: 10, height: 10, textWidth })
  const below = { sec: 0, para: 1, control: 0, cellPath: [] }
  expect([...workbookOf(readSheetPicture(doc, below)!)!]).toEqual([7])
})

it('leaves other pictures alone', () => {
  const doc = put(png(400, 200), 200, 100)
  expect(() => find(doc)).toThrow('no sheet picture')
})
