// wordpad2 fork
import { crc32 } from 'node:zlib'
import { expect, it, vi } from 'vitest'
import { workbookOf } from '@genoffice/electron-utils/sheet-picture'

vi.mock('electron', () => ({}))
vi.mock('../../sheets/src/main/sheets-main', () => ({}))
vi.mock('../../sheets/src/main/pdf-export', () => ({}))
const { putWorkbook } = await import('../src/main/sheet-picture')

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

it('carries a workbook in a chunk before the end', () => {
  const book = Uint8Array.from({ length: 500 }, (_, i) => i % 251)
  const png = Buffer.from(putWorkbook(PNG, book))
  expect([...workbookOf(png)!]).toEqual([...book])
  expect(png.subarray(-12)).toEqual(PNG.subarray(-12))
  const at = PNG.length - 12
  expect(png.readUInt32BE(at + 8 + book.length)).toBe(
    crc32(png.subarray(at + 4, at + 8 + book.length)),
  )
})

it('finds none in another picture, a cut one or no picture', () => {
  expect(workbookOf(PNG)).toBeNull()
  expect(workbookOf(Buffer.from(putWorkbook(PNG, new Uint8Array(99))).subarray(0, -40))).toBeNull()
  expect(workbookOf(new Uint8Array(3))).toBeNull()
})
