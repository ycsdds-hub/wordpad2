// wordpad2 fork: the data of a calculation table (계산표). It knows nothing of Univer or the editor:
// the window fills it, the document keeps it as JSON, and the table in the text shows it.

/** what was typed into a cell; a formula is a string starting with "=" */
export type CalcInput = string | number | boolean
/** a plain text or number shown as typed, or [what was typed, what it shows, number format] */
export type CalcCell = string | number | [CalcInput, string, string]
export interface CalcSheet {
  v: 1
  rows: CalcCell[][]
}

/** most cells a calculation table can hold */
export const MAX_CALC_CELLS = 5000

const isInput = (x: unknown): x is CalcInput =>
  typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x))

export const isCell = (x: unknown): x is CalcCell =>
  typeof x === 'string' ||
  (typeof x === 'number' && Number.isFinite(x)) ||
  (Array.isArray(x) &&
    x.length === 3 &&
    isInput(x[0]) &&
    typeof x[1] === 'string' &&
    typeof x[2] === 'string')

/** reads the kept JSON; null for anything that is not a calculation table */
export function parseCalcSheet(json: string): CalcSheet | null {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return null
  }
  const { v, rows } = (raw ?? {}) as { v?: unknown; rows?: unknown }
  if (v !== 1 || !Array.isArray(rows) || rows.length === 0) return null
  const width = Array.isArray(rows[0]) ? rows[0].length : 0
  if (width === 0 || width * rows.length > MAX_CALC_CELLS) return null
  if (!rows.every((r) => Array.isArray(r) && r.length === width && r.every(isCell))) return null
  return { v: 1, rows: rows as CalcCell[][] }
}

export const shownText = (cell: CalcCell): string => (Array.isArray(cell) ? cell[1] : String(cell))

export const isFormula = (cell: CalcCell): boolean =>
  Array.isArray(cell) && typeof cell[0] === 'string' && cell[0].startsWith('=')

/** Markdown keeps neither the ends nor runs of white space in a cell */
export const sameText = (a: string, b: string): boolean =>
  a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim()

/** a value typed by hand in the text's table, read the way a spreadsheet would */
export function cellFromText(text: string): CalcCell {
  const s = text.trim()
  const m = /^(-?)(0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)(?:\.(\d+))?(%?)$/.exec(s)
  if (!m || s.replace(/\D/g, '').length > 15) return s
  const digits = m[3] ? `.${'0'.repeat(m[3].length)}` : ''
  const plain = Number(s.replace(/[,%]/g, ''))
  if (m[4]) return [Number((plain / 100).toPrecision(15)), s, `0${digits}%`]
  if (m[2]!.includes(',')) return [plain, s, `#,##0${digits}`]
  return String(plain) === s ? plain : [plain, s, `0${digits}`]
}

/** how many of the list are left without the ones at the end that hold nothing */
export const lastFilled = <T>(list: T[], filled: (item: T) => boolean): number =>
  list.reduce((n, item, i) => (filled(item) ? i + 1 : n), 0)

/**
 * How big the document's table becomes. The sheet comes back without its empty end; the table's own
 * empty end stays.
 */
export function tableSize(old: CalcCell[][], sheet: CalcSheet): { height: number; width: number } {
  const filled = (cell: CalcCell) => shownText(cell) !== ''
  const size = (now: number, used: number, total: number) =>
    now >= used ? Math.max(now, total) : total - (used - now)
  const usedWidth = Math.max(0, ...old.map((row) => lastFilled(row, filled)))
  return {
    height: size(
      sheet.rows.length,
      lastFilled(old, (row) => row.some(filled)),
      old.length,
    ),
    width: size(sheet.rows[0]!.length, usedWidth, old[0]!.length),
  }
}

/** what a table cell's text cannot say by itself, for the document to keep; null when it says it all */
export function cellToKeep(cell: CalcCell): string | null {
  const full = Array.isArray(cell) ? cell : [cell, String(cell), '']
  return !isFormula(cell) && JSON.stringify(cellFromText(String(full[1]))) === JSON.stringify(cell)
    ? null
    : JSON.stringify(full)
}

/** the cell kept beside a table cell's text; the text wins where someone changed it (`lost`: a formula went) */
export function keptCell(json: string | null, text: string): { cell: CalcCell; lost: boolean } {
  let cell: unknown = null
  try {
    if (json) cell = JSON.parse(json)
  } catch {
    // not ours, or damaged: the text is all there is
  }
  if (!isCell(cell) || !Array.isArray(cell)) return { cell: cellFromText(text), lost: false }
  if (sameText(cell[1], text)) return { cell, lost: false }
  return { cell: cellFromText(text), lost: isFormula(cell) }
}

export const columnName = (c: number): string =>
  (c >= 26 ? columnName(Math.floor(c / 26) - 1) : '') + String.fromCharCode(65 + (c % 26))

/**
 * The kept sheet with what the writer changed by hand in the text's table taken in: the text wins.
 * `lost` names the formulas that became values that way.
 */
export function withTextEdits(
  kept: CalcSheet,
  text: string[][],
): { sheet: CalcSheet; lost: string[] } {
  const sameShape =
    text.length === kept.rows.length && text.every((r) => r.length === kept.rows[0]!.length)
  const lost: string[] = []
  const formulaLost = (cell: CalcCell, r: number, c: number) => {
    if (isFormula(cell)) lost.push(`${columnName(c)}${r + 1}`)
  }
  if (!sameShape) {
    // shortcut: formulas are not moved along with rows added or removed by hand; do so if asked for
    kept.rows.forEach((row, r) => row.forEach((cell, c) => formulaLost(cell, r, c)))
    const width = Math.max(1, ...text.map((r) => r.length))
    const rows = text.map((r) => Array.from({ length: width }, (_, c) => cellFromText(r[c] ?? '')))
    return { sheet: { v: 1, rows }, lost }
  }
  const rows = kept.rows.map((row, r) =>
    row.map((cell, c) => {
      if (sameText(shownText(cell), text[r]![c]!)) return cell
      formulaLost(cell, r, c)
      return cellFromText(text[r]![c]!)
    }),
  )
  return { sheet: { v: 1, rows }, lost }
}

/** a document's table: the text of each cell and the value kept beside it */
export type CalcRows = { text: string; calc: string | null }[][]

export interface OpenedCalc {
  rows: CalcRows
  sheet: CalcSheet
  /** formulas that text typed over them replaced */
  lost: string[]
}

export function readCalcRows(rows: CalcRows): OpenedCalc {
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
export function calcRowsOf(
  sheet: CalcSheet,
  old: CalcSheet | null,
): { text: string; calc?: string }[][] {
  const { height, width } = tableSize((old ?? sheet).rows, sheet)
  return Array.from({ length: height }, (_, r) =>
    Array.from({ length: width }, (_, c) => {
      const cell = sheet.rows[r]?.[c] ?? ''
      const calc = cellToKeep(cell)
      return { text: shownText(cell).trim(), ...(calc ? { calc } : {}) }
    }),
  )
}
