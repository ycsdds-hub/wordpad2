// wordpad2 fork: the calculation table (계산표) of the whiteboard, on the real engine
import { ensureWhiteboardEngineSync } from '@genoffice/whiteboard-engine/node'
import { beforeAll, describe, expect, it } from 'vitest'
import { readBoardCalc } from '../src/renderer/calc/WhiteboardCalc'
import { WhiteboardSession } from '../src/renderer/document/session'

const calc = (shown: string) => JSON.stringify(['=SUM(A2:A3)', shown, ''])
const rows = (first: string, sum: string) => [
  [{ text: '값' }],
  [{ text: first }],
  [{ text: '2500' }],
  [{ text: sum, calc: calc(sum) }],
]
const tableOf = (session: WhiteboardSession) =>
  session.getDocument().objects.find((o) => o.kind === 'table')!

beforeAll(() => ensureWhiteboardEngineSync())

describe('calculation table on the whiteboard', () => {
  it('is saved with its formulas and changed in one undo step', async () => {
    const session = WhiteboardSession.createBlank('calc')
    expect(session.setTableCalc(null, rows('1000', '3500'))).toBe(true)
    const { bytes } = await session.serializeForSave()
    const reopened = WhiteboardSession.fromBytes(bytes)
    const { id } = tableOf(reopened)
    expect(readBoardCalc(tableOf(reopened))).toMatchObject({
      lost: [],
      sheet: { v: 1, rows: [['값'], [1000], [2500], [['=SUM(A2:A3)', '3500', '']]] },
    })
    reopened.setTableCalc(id, [...rows('4000', '6500'), [{ text: '끝' }]])
    expect(readBoardCalc(tableOf(reopened)).sheet.rows.slice(3)).toEqual([
      [['=SUM(A2:A3)', '6500', '']],
      ['끝'],
    ])
    expect(tableOf(reopened).height).toBe(290)
    reopened.undo()
    expect(tableOf(reopened)).toEqual(tableOf(WhiteboardSession.fromBytes(bytes)))
    expect(reopened.canUndo()).toBe(false)
  })

  it('lets text typed over a formula win', () => {
    const session = WhiteboardSession.createBlank('calc')
    session.setTableCalc(null, rows('1000', '3500'))
    session.updateTable(tableOf(session).id, { cells: [{ row: 3, col: 0, text: '많음' }] })
    const opened = readBoardCalc(tableOf(session))
    expect(opened.lost).toEqual(['A4'])
    session.setTableCalc(tableOf(session).id, [[{ text: '하나' }]])
    expect('wpCalc' in tableOf(session)).toBe(false)
  })
})
