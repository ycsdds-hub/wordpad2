// wordpad2 fork: a calculation table (계산표) in an HTML page is an ordinary table. A cell whose text
// cannot say what was typed (a formula, a rounded number) keeps that in a `data-wp-calc` attribute.
// Like every edit here, putting a sheet back is a set of small changes to the source text.
import {
  cellToKeep,
  columnName,
  keptCell,
  MAX_CALC_CELLS,
  shownText,
  tableSize,
  type CalcCell,
  type CalcSheet,
} from '@genoffice/ui/calc-sheet'
import { CELL_STYLE } from '../document/insert-presets'
import { escapeText, type HtmlOp } from '../document/ops'
import { ancestorsOf, childrenOf, type ElementEntry, type ParseMap } from '../document/parse-map'

export const CALC_ATTR = 'data-wp-calc'

/** what a cell may hold besides text: anything else would be lost when the cell is rewritten */
const TEXT_TAGS = new Set([
  'a', 'abbr', 'b', 'bdi', 'big', 'br', 'code', 'del', 'div', 'em', 'font', 'i', 'ins', 'kbd', 'mark',
  'p', 's', 'small', 'span', 'strong', 'sub', 'sup', 'tt', 'u',
]) // prettier-ignore
const BLOCKS = new Set(['p', 'div'])

interface Row {
  entry: ElementEntry
  el: Element
  cells: { entry: ElementEntry; el: Element }[]
}
export interface CalcTable {
  sid: number
  /** the table's own source, to tell whether it changed since */
  source: string
  rows: Row[]
  sheet: CalcSheet
  /** formulas that text typed over them replaced */
  lost: string[]
}

function cellText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue!.replace(/\s+/g, ' ')
  const tag = node.nodeName.toLowerCase()
  if (tag === 'br') return '\n'
  const text = [...node.childNodes].map(cellText).join('')
  return BLOCKS.has(tag) ? `\n${text}\n` : text
}

const readText = (cell: Element): string =>
  cellText(cell)
    .replace(/ *\n[ \n]*/g, '\n')
    .trim()

/** the source's non-blank runs of text inside an element */
function textRuns(text: string, map: ParseMap, e: ElementEntry): { sid: number; index: number }[] {
  const own = e.textNodes.flatMap(([from, to], index) =>
    text.slice(from, to).trim() ? [{ sid: e.sid, index }] : [],
  )
  return [...own, ...childrenOf(map, e.sid).flatMap((child) => textRuns(text, map, child))]
}

/** the table around an element as a sheet; null where there is none, or one a sheet cannot stand for */
export function readCalcTable(text: string, map: ParseMap, sid: number): CalcTable | null {
  const self = map.bySid.get(sid)
  const table = self && [self, ...ancestorsOf(map, sid)].find((e) => e.tag === 'table')
  if (!table) return null
  const source = text.slice(...table.range)
  const inside = map.elements.filter(
    (e) => e.range[0] >= table.inner[0] && e.range[1] <= table.inner[1],
  )
  const entries = inside
    .filter((e) => e.tag === 'tr')
    .map((entry) => ({
      entry,
      cells: childrenOf(map, entry.sid).filter((e) => e.tag === 'td' || e.tag === 'th'),
    }))
  const width = entries[0]?.cells.length ?? 0
  if (!width || width * entries.length > MAX_CALC_CELLS) return null

  // the same table once more as elements, for decoded text and attributes
  const doc = new DOMParser().parseFromString(source, 'text/html')
  const trs = [...doc.querySelectorAll('tr')]
  if (trs.length !== entries.length) return null
  const rows: Row[] = []
  for (const [r, { entry, cells }] of entries.entries()) {
    const els = [...trs[r]!.children].filter((el) => el.matches('td, th'))
    if (cells.length !== width || els.length !== width) return null
    rows.push({ entry, el: trs[r]!, cells: cells.map((cell, c) => ({ entry: cell, el: els[c]! })) })
  }
  const plain = rows.every((row) =>
    row.cells.every(({ entry, el }) => {
      const { colSpan, rowSpan } = el as HTMLTableCellElement
      if (colSpan !== 1 || rowSpan !== 1) return false
      if (![...el.querySelectorAll('*')].every((x) => TEXT_TAGS.has(x.localName))) return false
      // words hidden from the AI must not come out of their mark when the cell is rewritten
      return !el.querySelector('[data-gx-redact]') || textRuns(text, map, entry).length === 1
    }),
  )
  if (!plain) return null

  const lost: string[] = []
  const sheet: CalcSheet = {
    v: 1,
    rows: rows.map((row, r) =>
      row.cells.map(({ el }, c): CalcCell => {
        const kept = keptCell(el.getAttribute(CALC_ATTR), readText(el))
        if (kept.lost) lost.push(`${columnName(c)}${r + 1}`)
        return kept.cell
      }),
    ),
  }
  return { sid: table.sid, source, rows, sheet, lost }
}

const cellHtml = (cell: CalcCell): string =>
  shownText(cell).trim().split('\n').map(escapeText).join('<br>')

/** a new cell or row that looks like the one before it */
function blankLike(el: Element): Element {
  const copy = el.cloneNode(false) as Element
  for (const { name } of [...copy.attributes])
    if (name === 'id' || name === CALC_ATTR || name.startsWith('data-gx-'))
      copy.removeAttribute(name)
  return copy
}

function newCell(like: Element, cell: CalcCell): Element {
  const el = blankLike(like)
  const kept = cellToKeep(cell)
  if (kept) el.setAttribute(CALC_ATTR, kept)
  el.innerHTML = cellHtml(cell)
  return el
}

/** the changes that put a sheet into the table it came from; only the cells that differ are touched */
export function calcTableOps(
  text: string,
  map: ParseMap,
  table: CalcTable,
  sheet: CalcSheet,
): HtmlOp[] {
  const { rows } = table
  const { height, width } = tableSize(table.sheet.rows, sheet)
  const want = (r: number, c: number): CalcCell => sheet.rows[r]?.[c] ?? ''
  const ops: HtmlOp[] = []
  rows.forEach((row, r) => {
    if (r >= height) {
      ops.push({ op: 'remove', sid: row.entry.sid })
      return
    }
    row.cells.forEach(({ entry, el }, c) => {
      if (c >= width) {
        ops.push({ op: 'remove', sid: entry.sid })
        return
      }
      const cell = want(r, c)
      const kept = cellToKeep(cell)
      if (kept !== el.getAttribute(CALC_ATTR))
        ops.push({ op: 'set_attr', sid: entry.sid, name: CALC_ATTR, value: kept })
      const shown = shownText(cell).trim()
      if (shown === readText(el)) return
      const runs = textRuns(text, map, entry)
      // one run of text keeps the bold, colour or link around it
      ops.push(
        runs.length === 1 && !shown.includes('\n')
          ? { op: 'set_text_node', ...runs[0]!, text: shown }
          : { op: 'set_inner_html', sid: entry.sid, html: cellHtml(cell) },
      )
    })
    if (width > row.cells.length) {
      const last = row.cells.at(-1)!
      const html = Array.from(
        { length: width - row.cells.length },
        (_, i) => newCell(last.el, want(r, row.cells.length + i)).outerHTML,
      ).join('')
      ops.push({ op: 'insert_html', sid: last.entry.sid, position: 'after', html })
    }
  })
  if (height > rows.length) {
    const last = rows.at(-1)!
    const lineStart = text.lastIndexOf('\n', last.entry.range[0] - 1) + 1
    const indent = /^[ \t]*/.exec(text.slice(lineStart, last.entry.range[0]))![0]
    const html = Array.from({ length: height - rows.length }, (_, i) => {
      const tr = blankLike(last.el)
      for (let c = 0; c < width; c++)
        tr.append(newCell((last.cells[c] ?? last.cells.at(-1)!).el, want(rows.length + i, c)))
      return `\n${indent}${tr.outerHTML}`
    }).join('')
    ops.push({ op: 'insert_html', sid: last.entry.sid, position: 'after', html })
  }
  return ops
}

/** a new table for a sheet, in the look of the ribbon's own table */
export function newCalcTableHtml(sheet: CalcSheet): string {
  const like = document.createElement('td')
  like.setAttribute('style', CELL_STYLE)
  const rows = sheet.rows.map(
    (row) => `    <tr>${row.map((cell) => newCell(like, cell).outerHTML).join('')}</tr>`,
  )
  return [
    '<table style="width: 100%; border-collapse: collapse;">',
    `  <tbody>\n${rows.join('\n')}\n  </tbody>`,
    '</table>',
  ].join('\n')
}
