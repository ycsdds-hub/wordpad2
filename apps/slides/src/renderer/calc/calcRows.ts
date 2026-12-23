// wordpad2 fork: a slide table's cells as a calculation sheet (계산표), and back
import {
  cellToKeep,
  columnName,
  keptCell,
  shownText,
  tableSize,
  type CalcSheet,
} from '@genoffice/ui/calc-sheet'
import type { SetTableCalcOp, TableCalcRows } from '../../shared/ipc'

export interface OpenedCalc {
  rows: TableCalcRows
  sheet: CalcSheet
  /** formulas that text typed over them replaced */
  lost: string[]
}

export function readCalcRows(rows: TableCalcRows): OpenedCalc {
  const lost: string[] = []
  const sheet: CalcSheet = {
    v: 1,
    rows: rows.map((row, r) =>
      row.map(({ text, calc }, c) => {
        const kept = keptCell(calc, text)
        if (kept.lost) lost.push(`${columnName(c)}${r + 1}`)
        return kept.cell
      }),
    ),
  }
  return { rows, sheet, lost }
}

/** the table's new cells; `old` is the sheet it had, whose empty end it keeps */
export function calcRowsOf(sheet: CalcSheet, old: CalcSheet | null): SetTableCalcOp['rows'] {
  const { height, width } = tableSize((old ?? sheet).rows, sheet)
  return Array.from({ length: height }, (_, r) =>
    Array.from({ length: width }, (_, c) => {
      const cell = sheet.rows[r]?.[c] ?? ''
      const calc = cellToKeep(cell)
      return { text: shownText(cell).trim(), ...(calc ? { calc } : {}) }
    }),
  )
}
