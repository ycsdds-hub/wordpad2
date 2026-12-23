import { describe, expect, it } from 'vitest'
import { calcRowsOf, readCalcRows } from '../src/renderer/calc/calcRows'

const SUM = JSON.stringify(['=SUM(A1:A2)', '3,500', '#,##0'])

describe('a slide table as a calculation sheet', () => {
  it('goes to a sheet and back', () => {
    const rows = [
      [{ text: '1000', calc: null }],
      [{ text: '2,500', calc: null }],
      [{ text: '3,500', calc: SUM }],
    ]
    const { sheet, lost } = readCalcRows(rows)
    expect(lost).toEqual([])
    expect(sheet.rows).toEqual([[1000], [[2500, '2,500', '#,##0']], [['=SUM(A1:A2)', '3,500', '#,##0']]]) // prettier-ignore
    expect(calcRowsOf(sheet, sheet)).toEqual([
      [{ text: '1000' }],
      [{ text: '2,500' }],
      [{ text: '3,500', calc: SUM }],
    ])
  })

  it('takes text typed over a formula, and keeps the empty end of the table', () => {
    const { sheet, lost } = readCalcRows([
      [{ text: '4000', calc: SUM }, { text: '', calc: null }],
      [{ text: '', calc: null }, { text: '', calc: null }],
    ]) // prettier-ignore
    expect(lost).toEqual(['A1'])
    expect(calcRowsOf({ v: 1, rows: [[4000]] }, sheet)).toEqual([
      [{ text: '4000' }, { text: '' }],
      [{ text: '' }, { text: '' }],
    ])
  })
})
