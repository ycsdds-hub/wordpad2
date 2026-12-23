// wordpad2 fork: a calculation table (계산표) in a Word document is an ordinary table whose formulas
// are fields, which docx-engine already reads and writes. A formula Word can calculate is Word's own
// formula field (`=SUM(A2:A3) \# "#,##0"`). Anything else goes into an ADDIN field, which Word keeps
// but never recalculates, so its value cannot turn into an error there.
import type { Node as PmNode, Schema } from '@tiptap/pm/model'
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { removeColumn, removeRow, TableMap, type TableRect } from '@tiptap/pm/tables'
import {
  cellFromText,
  columnName,
  isCell,
  isFormula,
  lastFilled,
  MAX_CALC_CELLS,
  shownText,
  type CalcCell,
  type CalcSheet,
} from '@genoffice/ui/calc-sheet'
import {
  columnWidthsPx,
  copyCellFormatting,
  insertColumnAt,
  insertRowAt,
  pctOf,
  reflowColumns,
} from '../ai/table-ops'
import { blankTableModel } from '../components/ribbon-tabs'
import { tableModelToPmNode } from '../editor/convert'

export interface CalcTable {
  pos: number
  node: PmNode
}

const ADDIN = 'ADDIN WPCALC '
/** formulas both Word and the sheet calculate, and to the same value */
const WORD_FORMULA =
  /^=(?:(?:SUM|PRODUCT|AVERAGE|MIN|MAX|ROUND)(?=\()|[A-Z]{1,2}[1-9]\d{0,3}(?![\w(])|\d+(?:\.\d+)?(?![\w.])|[-+*/(),: ])+$/i
const WORD_FIELD = /^(=[^\\"]*?)\s*(?:\\#\s*(?:"([#0,.]*)"|([#0,.]+))\s*)?$/

/** the field instruction that keeps the cell; null when its text alone says it all */
export function fieldOfCell(cell: CalcCell, sheet: CalcSheet): string | null {
  if (!Array.isArray(cell)) {
    return JSON.stringify(cellFromText(String(cell))) === JSON.stringify(cell)
      ? null
      : ADDIN + JSON.stringify([cell, String(cell), ''])
  }
  const [input, , pattern] = cell
  if (!isFormula(cell)) {
    return JSON.stringify(cellFromText(cell[1])) === JSON.stringify(cell)
      ? null
      : ADDIN + JSON.stringify(cell)
  }
  // Word reads "10%" as 10, so a sheet with percentages is not left to it
  const percent = sheet.rows.some((row) => row.some((c) => shownText(c).trim().endsWith('%')))
  if (!percent && WORD_FORMULA.test(String(input)) && /^[#0,.]*$/.test(pattern))
    return pattern ? `${input} \\# "${pattern}"` : String(input)
  return ADDIN + JSON.stringify(cell)
}

/** the cell a field keeps; null for a field that is not a calculation table's */
export function cellOfField(instr: string, text: string): CalcCell | null {
  const s = instr.trim()
  if (s.startsWith(ADDIN)) {
    let cell: unknown
    try {
      cell = JSON.parse(s.slice(ADDIN.length))
    } catch {
      return null
    }
    if (!isCell(cell) || !Array.isArray(cell)) return null
    if (isFormula(cell)) return [cell[0], text, cell[2]]
    return cell[1].trim() === text.trim() ? cell : cellFromText(text)
  }
  const m = WORD_FIELD.exec(s)
  // =SUM(ABOVE) and bookmarks mean nothing in a sheet
  return m && WORD_FORMULA.test(m[1]!) ? [m[1]!, text, m[2] ?? m[3] ?? ''] : null
}

const isDeleted = (node: PmNode) => node.marks.some((m) => m.type.name === 'del')

function readCell(cell: PmNode): { text: string; instrs: Set<string>; plain: boolean } {
  const instrs = new Set<string>()
  const lines: string[] = []
  // text outside a field, so that the field is not all there is
  let plain = false
  cell.descendants((node) => {
    if (node.isTextblock) lines.push('')
    else if (node.isInline && !isDeleted(node)) {
      const text = node.isText ? node.text! : node.type.name === 'hardBreak' ? '\n' : ''
      lines[lines.length - 1] += text
      const field = node.marks.find((m) => m.type.name === 'instrField')
      if (field) instrs.add(String(field.attrs.instr))
      else if (text.trim()) plain = true
    }
  })
  return { text: lines.join('\n').trim(), instrs, plain }
}

const cellAt = (table: PmNode, r: number, c: number) => table.child(r).child(c)

/** rows of single cells with only text blocks inside: what a sheet can stand for */
function isGrid(table: PmNode): boolean {
  const width = table.firstChild?.childCount ?? 0
  if (!width || width * table.childCount > MAX_CALC_CELLS) return false
  let ok = true
  table.forEach((row) => {
    if (row.childCount !== width) ok = false
    row.forEach((cell) => {
      if (cell.attrs.colspan !== 1 || cell.attrs.rowspan !== 1) ok = false
      cell.forEach((block) => {
        if (!block.isTextblock) ok = false
      })
    })
  })
  return ok
}

/** what the table says as a sheet, and the formulas that text beside them replaced; null if it cannot be one */
export function readCalcTable(table: PmNode): { sheet: CalcSheet; lost: string[] } | null {
  if (!isGrid(table)) return null
  const lost: string[] = []
  let ok = true
  const rows = Array.from({ length: table.childCount }, (_, r) =>
    Array.from({ length: table.child(r).childCount }, (_, c): CalcCell => {
      const { text, instrs, plain } = readCell(cellAt(table, r, c))
      const cells = [...instrs].map((instr) => cellOfField(instr, text))
      // a date, a page number, =SUM(ABOVE): opening the table would turn it into plain text
      if (cells.some((cell) => cell === null)) ok = false
      if (cells.length === 1 && !plain) return cells[0]!
      if (cells.some((cell) => cell && isFormula(cell))) lost.push(`${columnName(c)}${r + 1}`)
      return cellFromText(text)
    }),
  )
  return ok ? { sheet: { v: 1, rows }, lost } : null
}

/** does the table hold a calculation table's field */
export function hasCalcField(table: PmNode): boolean {
  let found = false
  table.descendants((node) => {
    const field = node.marks.find((m) => m.type.name === 'instrField')
    if (field && !isDeleted(node) && cellOfField(String(field.attrs.instr), node.text ?? ''))
      found = true
    return !found
  })
  return found
}

/** the table of the document's own (not one inside another's cell) around a position */
export function tableAround(state: EditorState, pos: number): CalcTable | null {
  const $pos = state.doc.resolve(pos)
  for (let d = $pos.depth; d > 0; d--)
    if ($pos.node(d).type.name === 'docTable') return { pos: $pos.before(d), node: $pos.node(d) }
  const after = $pos.nodeAfter
  return after?.type.name === 'docTable' ? { pos, node: after } : null
}

/** marks that belong to the old text and not to how the cell looks */
const TEXT_MARKS = new Set([
  'link', 'comment', 'ins', 'del', 'refField', 'docSym', 'revisionOriginal', 'rprChange',
  'instrField', 'ctrlCheckbox',
]) // prettier-ignore

function cellContent(schema: Schema, cell: PmNode, text: string, instr: string | null): PmNode[] {
  const block = cell.firstChild!
  let first: PmNode | null = null
  cell.descendants((node) => {
    if (!first && node.isText && !isDeleted(node)) first = node
    return !first
  })
  const look = ((first as PmNode | null)?.marks ?? []).filter((m) => !TEXT_MARKS.has(m.type.name))
  if (instr) {
    const marks = schema.marks.instrField!.create({ instr }).addToSet(look)
    // a field without text would not be there at all
    const one = text.replace(/\s*\n\s*/g, ' ') || ' '
    return [block.type.create(block.attrs, schema.text(one, marks))]
  }
  return text
    .split('\n')
    .map((line) => block.type.create(block.attrs, line ? schema.text(line, look) : null))
}

/** the sheet comes back without its empty end; the table's own empty end stays */
const newSize = (now: number, filled: number, total: number) =>
  now >= filled ? Math.max(now, total) : total - (filled - now)

const wholeTable = (tr: Transaction, pos: number): TableRect => {
  const table = tr.doc.nodeAt(pos)!
  const map = TableMap.get(table)
  return { map, table, tableStart: pos + 1, left: 0, top: 0, right: map.width, bottom: map.height }
}

/** shortcut: rows and columns come and go at the end, so a row put in the middle takes the look of
 *  the row that stood there; move the formatting along if anyone asks */
function resize(tr: Transaction, pos: number, height: number, width: number): void {
  const start = wholeTable(tr, pos)
  for (let r = start.map.height; r > height; r--) removeRow(tr, wholeTable(tr, pos), r - 1)
  const oldHeight = Math.min(start.map.height, height)
  if (height > oldHeight) {
    for (let r = oldHeight; r < height; r++) insertRowAt(tr, pos, r)
    copyCellFormatting(
      tr,
      pos,
      (rect) => rect.top >= oldHeight,
      (rect) => [oldHeight - 1, rect.left],
    )
  }
  if (width === start.map.width) {
    if (height > oldHeight) {
      const { table, map } = wholeTable(tr, pos)
      const widths = columnWidthsPx(table, map)
      reflowColumns(tr, pos, widths, pctOf(table, map, widths))
    }
    return
  }
  const { table, map } = wholeTable(tr, pos)
  const widths = columnWidthsPx(table, map)
  const pct = pctOf(table, map, widths)
  const total = widths?.reduce((sum, w) => sum + w, 0) ?? 0
  for (let c = map.width; c > width; c--) removeColumn(tr, wholeTable(tr, pos), c - 1)
  for (let c = map.width; c < width; c++) {
    insertColumnAt(tr, pos, c)
    widths?.push(widths[map.width - 1]!)
    pct.push(pct[map.width - 1]!)
  }
  copyCellFormatting(
    tr,
    pos,
    (rect) => rect.left >= map.width,
    (rect) => [rect.top, map.width - 1],
  )
  // more columns share the width the table had, so that it stays on the page
  const next = widths?.slice(0, width) ?? null
  const sum = next?.reduce((a, w) => a + w, 0) ?? 0
  const scale = sum > total ? total / sum : 1
  reflowColumns(tr, pos, next && next.map((w) => w * scale), pct.slice(0, width))
}

/** writes the cells that differ, so the others keep their formatting and their own bytes */
function writeCells(tr: Transaction, pos: number, sheet: CalcSheet): void {
  const table = tr.doc.nodeAt(pos)!
  const changes: { from: number; to: number; content: PmNode[] }[] = []
  table.forEach((row, rowOffset, r) =>
    row.forEach((cell, cellOffset, c) => {
      const want = sheet.rows[r]?.[c] ?? ''
      const text = shownText(want).trim()
      const instr = fieldOfCell(want, sheet)
      const now = readCell(cell)
      const sameField = instr ? now.instrs.has(instr) && !now.plain : now.instrs.size === 0
      if (now.text === text && sameField) return
      const from = pos + 1 + rowOffset + 1 + cellOffset + 1
      changes.push({
        from,
        to: from + cell.content.size,
        content: cellContent(table.type.schema, cell, text, instr),
      })
    }),
  )
  for (const { from, to, content } of changes.reverse()) tr.replaceWith(from, to, content)
}

/** puts the sheet in the document: into `target`, or as a new table where the cursor is */
export function putCalcTable(
  state: EditorState,
  sheet: CalcSheet,
  target: CalcTable | null,
): Transaction {
  const tr = state.tr
  const height = sheet.rows.length
  const width = sheet.rows[0]!.length
  if (target) {
    const old = readCalcTable(target.node)!.sheet.rows
    const filled = (cell: CalcCell | undefined) => cell !== undefined && shownText(cell) !== ''
    const oldHeight = lastFilled(old, (row) => row.some(filled))
    const oldWidth = Math.max(0, ...old.map((row) => lastFilled(row, filled)))
    resize(
      tr,
      target.pos,
      newSize(height, oldHeight, old.length),
      newSize(width, oldWidth, old[0]!.length),
    )
    writeCells(tr, target.pos, sheet)
    return tr
  }
  const { schema, selection } = state
  const table = schema.nodeFromJSON(tableModelToPmNode(blankTableModel(height, width)))
  const { $from } = selection
  const block = $from.depth > 0 ? $from.node(1) : null
  let at = $from.depth > 0 ? $from.after(1) : selection.to
  const empty = () => schema.nodes.docParagraph!.create()
  if (block?.isTextblock && block.content.size === 0) {
    at = $from.before(1)
    tr.insert(at, table)
  } else {
    // two tables with nothing between them are one table to Word
    const apart = tr.doc.resolve(at).nodeBefore?.type.name === 'docTable'
    tr.insert(at, apart ? [empty(), table, empty()] : [table, empty()])
    if (apart) at += 2
  }
  writeCells(tr, at, sheet)
  return tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1)))
}
