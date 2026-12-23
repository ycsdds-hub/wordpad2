// wordpad2 fork: the calculation table (계산표) of a Hangul document, on the real engine
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import init, { HwpDocument } from '@rhwp/core'
import { beforeAll, describe, expect, it } from 'vitest'
import { readCalcTable, writeCalcTable } from '../studio-plugin/calc-table.mjs'

const require = createRequire(import.meta.url)
beforeAll(async () => {
  const wasm = join(dirname(require.resolve('@rhwp/core')), 'rhwp_bg.wasm')
  await init({ module_or_path: readFileSync(wasm) })
})

const all = () => true
const sum = (text: string) => ({
  text,
  calc: JSON.stringify(['=SUM(A2:A3)', text, '#,##0']),
  formula: '=SUM(A2:A3)',
  format: '%.0f,',
})
const IF = JSON.stringify(['=IF(A2>500,"큼","작음")', '큼', ''])
const ROWS = [[{ text: '값' }], [{ text: '1000' }], [{ text: '2500' }], [sum('3,500')]]

function made(rows: Parameters<typeof writeCalcTable>[1]['rows'] = ROWS) {
  const doc = HwpDocument.createEmpty()
  doc.createBlankDocument()
  const at = { sec: 0, para: 0, offset: 0, after: false }
  return { doc, table: writeCalcTable(doc, { table: null, at, rows, changed: all }) }
}
const fields = (doc: HwpDocument) => JSON.parse(doc.getFieldList()) as { fieldType: string }[]

describe('calculation table in a Hangul document', () => {
  it('keeps a formula as the formula field of Hancom, in both formats', () => {
    const { doc, table } = made()
    const want = [
      [{ text: '값' }],
      [{ text: '1000' }],
      [{ text: '2500' }],
      [{ text: '3,500', formula: '=SUM(A2:A3)', format: '%.0f,', shown: '3,500' }],
    ]
    expect(readCalcTable(doc, table)).toEqual(want)
    for (const bytes of [doc.exportHwp(), doc.exportHwpx()])
      expect(readCalcTable(new HwpDocument(bytes), table)).toEqual(want)
  })

  it('keeps what Hancom cannot calculate, or shows otherwise, in the memo of a field', () => {
    const wrong = { ...sum('3.5천'), calc: JSON.stringify(['=SUM(A2:A3)', '3.5천', '0.0,"천"']) }
    const { doc, table } = made([...ROWS, [{ text: '큼', calc: IF }], [wrong]])
    const want = [
      { text: '큼', calc: IF },
      { text: '3.5천', calc: wrong.calc },
    ]
    for (const file of [doc, new HwpDocument(doc.exportHwp()), new HwpDocument(doc.exportHwpx())])
      expect(readCalcTable(file, table)!.slice(4).flat()).toEqual(want)
  })

  it('leaves no field behind where a formula becomes a value, and grows and shrinks', () => {
    const { doc, table } = made([...ROWS, [{ text: '큼', calc: IF }]])
    const bigger = [
      [{ text: '값' }, { text: '둘째' }],
      [{ text: '1000' }, { text: '' }],
      [{ text: '2500' }, { text: '' }],
      [{ text: '끝' }, { text: '두\n줄' }],
      [{ text: '작음' }, { text: '' }],
      [{ text: '' }, { text: '새 줄' }],
    ]
    writeCalcTable(doc, { table, at: null, rows: bigger, changed: all })
    expect(readCalcTable(doc, table)).toEqual(bigger)
    expect(fields(doc)).toEqual([])
    const smaller = [[{ text: '하나' }], [{ text: '둘' }]]
    writeCalcTable(doc, { table, at: null, rows: smaller, changed: all })
    expect(readCalcTable(doc, table)).toEqual(smaller)
  })

  it('a new row does not take the formula of the one above', () => {
    const { doc, table } = made()
    const rows = [...ROWS, [{ text: '' }]]
    writeCalcTable(doc, { table, at: null, rows, changed: (r) => r > 3 })
    expect(readCalcTable(doc, table)![4]).toEqual([{ text: '' }])
    expect(fields(doc)).toHaveLength(1)
  })

  it('stands behind the table the caret was in', () => {
    const { doc, table } = made()
    const at = { sec: 0, para: table.para, offset: 0, after: true }
    const next = writeCalcTable(doc, { table: null, at, rows: ROWS, changed: all })
    expect(next.para).toBeGreaterThan(table.para)
    expect(readCalcTable(doc, next)).toEqual(readCalcTable(doc, table))
  })

  it('does not open merged cells, objects or fields of another kind', () => {
    const { doc, table } = made()
    const inner = JSON.stringify([{ controlIndex: table.control, cellIndex: 0, cellParaIndex: 0 }])
    const holder = made()
    holder.doc.createTableInCellByPath(0, table.para, inner, 0, '{"rowCount":1,"colCount":1}')
    expect(readCalcTable(holder.doc, holder.table)).toBeNull()
    doc.insertClickHereFieldInCell(
      0,
      table.para,
      table.control,
      0,
      0,
      0,
      false,
      '이름',
      '',
      '',
      true,
    )
    expect(readCalcTable(doc, table)).toBeNull()
    const other = made()
    other.doc.mergeTableCells(0, other.table.para, other.table.control, 0, 0, 1, 0)
    expect(readCalcTable(other.doc, other.table)).toBeNull()
  })
})
