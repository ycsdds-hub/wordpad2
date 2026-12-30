// wordpad2 fork: a spreadsheet on the board as its picture, on the real engine
import { ensureWhiteboardEngineSync } from '@genoffice/whiteboard-engine/node'
import { beforeAll, expect, it } from 'vitest'
import { readBoardSheet } from '../src/renderer/calc/WhiteboardSheetPicture'
import { WhiteboardSession } from '../src/renderer/document/session'

const chunk = (type: string, data: Uint8Array) => {
  const out = new Uint8Array(12 + data.length)
  new DataView(out.buffer).setUint32(0, data.length)
  out.set(new TextEncoder().encode(type), 4)
  out.set(data, 8)
  return out
}
/** the header of a picture, with `book` as its workbook */
const picture = (width: number, height: number, book?: number) => {
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header.set([8, 6], 8)
  return Uint8Array.from([
    ...[137, 80, 78, 71, 13, 10, 26, 10],
    ...chunk('IHDR', header),
    ...(book === undefined ? [] : chunk('wpXs', Uint8Array.of(80, 75, 3, 4, book))),
    ...chunk('IEND', new Uint8Array()),
  ])
}
const images = (session: WhiteboardSession) =>
  session.getDocument().objects.filter((o) => o.kind === 'image')

beforeAll(() => ensureWhiteboardEngineSync())

it('keeps the picture byte for byte, and its place and scale when it changes', async () => {
  const session = WhiteboardSession.createBlank('sheet')
  const first = picture(400, 200, 1)
  expect(session.putSheetPicture(null, { png: first, width: 200, height: 100 }, '시트')).toBe(true)
  const reopened = WhiteboardSession.fromBytes((await session.serializeForSave()).bytes)
  const before = images(reopened)[0]!
  expect(before).toMatchObject({ width: 200, height: 100 })
  expect(readBoardSheet(reopened, before)).toEqual(first)

  // drawn at half its pixels; the changed sheet is wider and lower
  const second = picture(800, 100, 2)
  const sheet = { png: second, width: 400, height: 50 }
  expect(reopened.putSheetPicture(before.id, sheet, '시트')).toBe(true)
  const after = images(reopened)
  expect(after).toHaveLength(1)
  expect(after[0]).toMatchObject({ x: before.x, y: before.y, width: 400, height: 50 })
  expect(readBoardSheet(reopened, after[0])).toEqual(second)

  reopened.undo()
  expect(images(reopened)).toEqual([before])
  expect(readBoardSheet(reopened, before)).toEqual(first)
  expect(reopened.canUndo()).toBe(false)
})

it('takes no other picture for a sheet', () => {
  const session = WhiteboardSession.createBlank('plain')
  session.putSheetPicture(null, { png: picture(10, 10), width: 10, height: 10 }, '')
  expect(readBoardSheet(session, images(session)[0])).toBeNull()
  expect(readBoardSheet(session, undefined)).toBeNull()
})

it('leaves pictures no page shows out of the file, and undo still has them', async () => {
  const session = WhiteboardSession.createBlank('trash')
  session.putSheetPicture(null, { png: picture(40, 20, 1), width: 40, height: 20 }, 'a')
  session.putSheetPicture(null, { png: picture(60, 30, 2), width: 60, height: 30 }, 'b')
  const both = (await session.serializeForSave()).bytes
  const reopened = WhiteboardSession.fromBytes(both)
  const [first, second] = images(reopened)
  reopened.setSelection([first!.id])
  reopened.deleteSelected()
  expect(images(reopened)).toEqual([second])

  const { bytes } = await reopened.serializeForSave()
  const saved = WhiteboardSession.fromBytes(bytes)
  expect(Object.keys(saved.getDocument().resources)).toHaveLength(1)
  expect(readBoardSheet(saved, images(saved)[0]!)).toEqual(picture(60, 30, 2))

  reopened.undo()
  const undone = WhiteboardSession.fromBytes((await reopened.serializeForSave()).bytes)
  expect(images(undone)).toHaveLength(2)
  expect(readBoardSheet(undone, images(undone)[0]!)).toEqual(picture(40, 20, 1))
})
