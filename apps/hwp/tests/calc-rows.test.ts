// wordpad2 fork: a Hangul table's cells as a calculation sheet, and back
import { describe, expect, it } from 'vitest'
import { calcRowsOf, readCalcRows } from '../src/renderer/calc/calcRows'

const read = [
  [{ text: '1,000' }],
  [{ text: '2500' }],
  [{ text: '3,500', formula: '=SUM(A1:A2)', format: '%.0f,', shown: '3,500' }],
]

describe('a Hangul table as a calculation sheet', () => {
  it('reads the formulas of Hancom and says which cells are as they were', () => {
    const opened = readCalcRows(read)!
    expect(opened.lost).toEqual([])
    expect(opened.sheet.rows[2]).toEqual([['=SUM(A1:A2)', '3,500', '#,##0']])
    expect(
      calcRowsOf(opened.sheet, opened)
        .flat()
        .map((c) => c.same),
    ).toEqual([true, true, true])
  })

  it('reads the general format with commas as the cell shows it', () => {
    const cell = { formula: '=A1/3', format: '%g,' }
    const rows = [[{ text: '1,333.33', shown: '1,333.33', ...cell }]]
    expect(readCalcRows(rows)!.sheet.rows).toEqual([[['=A1/3', '1,333.33', '#,##0.00']]])
  })

  it('lets text typed over a formula win, and writes that cell again', () => {
    const typed = read.map((row) => row.map((cell) => ({ ...cell })))
    typed[2]![0]!.text = '많음'
    const opened = readCalcRows(typed)!
    expect(opened.lost).toEqual(['A3'])
    expect(calcRowsOf(opened.sheet, opened)[2]).toEqual([{ text: '많음' }])
  })

  it('gives Hancom only the formulas it calculates the same way', () => {
    const native = (typed: string, shown: string, pattern = '') =>
      calcRowsOf({ v: 1, rows: [[[typed, shown, pattern]]] }, null)[0]![0]!.formula
    expect(native('=ROUND(A2/3,2)', '1.33', '0.00')).toBe('=ROUND(A2/3,2)')
    expect(native('=IF(A2>1,1,2)', '1')).toBeUndefined()
    expect(native('=COUNT(A1:A2)', '2')).toBeUndefined()
    expect(native('=A1&"원"', '1원')).toBeUndefined()
    expect(native('=A1/A2', '40%', '0%')).toBeUndefined()
  })

  it('does not open a table with a formula the sheet does not know', () => {
    expect(
      readCalcRows([[{ text: '1', formula: '=SUM(ABOVE)', format: '%g', shown: '1' }]]),
    ).toBeNull()
  })
})
