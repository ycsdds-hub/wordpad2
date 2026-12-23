// wordpad2 fork: the cells of a Hangul table as a calculation sheet (계산표), and back
import {
  cellToKeep,
  columnName,
  isFormula,
  keptCell,
  shownText,
  tableSize,
  type CalcSheet,
} from '@genoffice/ui/calc-sheet'
import type { CalcReadCell, CalcWriteCell } from '../../../studio-plugin/calc-table.mjs'

/** formulas both Hancom and the sheet calculate, and to the same value */
const HWP_FORMULA =
  /^=(?:(?:SUM|PRODUCT|AVERAGE|MIN|MAX|ROUND|ABS)(?=\()|[A-Z]{1,2}[1-9]\d{0,3}(?![\w(])|\d+(?:\.\d+)?(?![\w.])|[-+*/(),: ])+$/i

/** the number pattern of the sheet for a Hancom result format, as `shown` has it */
function patternOf(format: string, shown: string): string | null {
  const m = /^%(?:g|\.(\d)f)(,?)$/.exec(format || '%g')
  if (!m) return null
  if (m[1] === undefined && !m[2]) return ''
  const digits = m[1] === undefined ? (shown.split('.')[1]?.length ?? 0) : Number(m[1])
  return (m[2] ? '#,##0' : '0') + (digits ? `.${'0'.repeat(digits)}` : '')
}

function formatOf(pattern: string): string | null {
  if (!pattern) return '%g'
  const m = /^(#,##)?0(?:\.(0+))?$/.exec(pattern)
  return m && `%.${m[2]?.length ?? 0}f${m[1] ? ',' : ''}`
}

export interface OpenedCalc {
  sheet: CalcSheet
  /** formulas that text typed over them replaced */
  lost: string[]
}

/** null for a table with a formula the sheet does not know, such as =SUM(ABOVE) */
export function readCalcRows(rows: CalcReadCell[][]): OpenedCalc | null {
  const lost: string[] = []
  let foreign = false
  const sheet: CalcSheet = {
    v: 1,
    rows: rows.map((row, r) =>
      row.map(({ text, formula, format = '', shown = '', calc }, c) => {
        let json = calc ?? null
        if (formula) {
          const pattern = patternOf(format, shown)
          if (pattern === null || !HWP_FORMULA.test(formula)) foreign = true
          json = JSON.stringify([formula, shown, pattern ?? ''])
        }
        const kept = keptCell(json, text)
        if (kept.lost) lost.push(`${columnName(c)}${r + 1}`)
        return kept.cell
      }),
    ),
  }
  return foreign ? null : { sheet, lost }
}

/** the table's new cells; `old` is the table it had, whose empty end it keeps */
export function calcRowsOf(sheet: CalcSheet, old: OpenedCalc | null): CalcWriteCell[][] {
  const { height, width } = tableSize((old?.sheet ?? sheet).rows, sheet)
  // Hancom reads "10%" as text, so a sheet with percentages is not left to it
  const percent = sheet.rows.some((row) => row.some((c) => shownText(c).trim().endsWith('%')))
  return Array.from({ length: height }, (_, r) =>
    Array.from({ length: width }, (_, c) => {
      const cell = sheet.rows[r]?.[c] ?? ''
      const calc = cellToKeep(cell)
      const was = old?.sheet.rows[r]?.[c]
      // a cell whose formula is lost still has its field
      const same =
        JSON.stringify(was) === JSON.stringify(cell) &&
        !old?.lost.includes(`${columnName(c)}${r + 1}`)
      const out: CalcWriteCell = {
        text: shownText(cell).trim(),
        ...(was !== undefined && same ? { same } : {}),
      }
      if (!calc) return out
      out.calc = calc
      const format = Array.isArray(cell) && isFormula(cell) ? formatOf(cell[2]) : null
      if (format && !percent && HWP_FORMULA.test(String((cell as unknown[])[0])))
        Object.assign(out, { formula: String((cell as unknown[])[0]), format })
      return out
    }),
  )
}
