/**
 * wordpad2 fork: typing in the tables inside a cell, at any depth. Upstream made only
 * the cells of the first inner table editable, and only those without a table of their
 * own, so a click deeper down put the caret, and the typing, in the outer cell.
 */
import type { Run, TableCell, TableModel, TableParagraph } from '@genoffice/docx-engine'

/** what a run holds besides its text; retyping the paragraph as text would drop it */
const BEYOND_TEXT: ReadonlyArray<keyof Run> = [
  'commentIds',
  'del',
  'fldBeginXml',
  'image',
  'ins',
  'instrField',
  'link',
  'math',
  'noteRef',
  'refField',
  'refInstr',
  'rPrChange',
  'ruby',
  'sdtCheckboxXml',
  'sym',
  'xeTerm',
  'zoteroFieldId',
]

/** the tables drawn directly in a cell, not the ones inside those or in its shapes */
export const tablesIn = (td: HTMLElement): HTMLElement[] =>
  Array.from(td.querySelectorAll<HTMLElement>('table')).filter(
    (table) => table.parentElement!.closest('td, .doc-cell-boxes') === td,
  )

/** the drawn cells of one table with their model cells, which leave out merge continuations */
export function cellsOf(table: HTMLElement, model: TableModel): Array<[HTMLElement, TableCell]> {
  const tds = Array.from(table.querySelectorAll<HTMLElement>('td')).filter(
    (td) => td.closest('table') === table,
  )
  const cells = model.rows.flat().filter((cell) => cell.vMerge !== 'continue')
  return tds.flatMap((td, i) => (cells[i] ? [[td, cells[i]] as [HTMLElement, TableCell]] : []))
}

/** the drawn paragraphs that stand beside the tables of a cell; none when they do not match the model */
function ownParas(td: HTMLElement, cell: TableCell): HTMLElement[] {
  const wrapper = td.children.length === 1 ? td.children[0]! : null
  const host = wrapper?.matches('.cell-clip, .cell-vert') ? wrapper : td
  const paras = Array.from(host.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      el.tagName === 'DIV' &&
      !el.matches('.doc-cell-boxes') &&
      !el.querySelector('table'),
  )
  return paras.length === cell.paras.length ? paras : []
}

const isPlain = (para: TableParagraph | undefined) =>
  !para?.runs.some((run) => BEYOND_TEXT.some((key) => run[key] !== undefined))

export function setNestedEditable(table: HTMLElement, model: TableModel, editable: boolean): void {
  const set = (el: HTMLElement, on: boolean) =>
    el.setAttribute('contenteditable', on ? 'true' : 'false')
  for (const [td, cell] of cellsOf(table, model)) {
    if (td.hasAttribute('data-odt-protected-cell')) continue
    set(td, editable && !cell.nestedTables?.length)
    if (!cell.nestedTables?.length) continue
    ownParas(td, cell).forEach((el, i) => set(el, editable && isPlain(cell.richParas?.[i])))
    const inner = tablesIn(td)
    cell.nestedTables.forEach((nested, i) => {
      if (inner[i]) setNestedEditable(inner[i], nested, editable)
    })
  }
}

/** `model` with what was typed in the `dirty` elements of its drawing; the same object when nothing changed */
export function readNestedEdits(
  table: HTMLElement,
  model: TableModel,
  dirty: ReadonlySet<Element>,
  parasOf: (td: HTMLElement) => string[],
): TableModel {
  const edited = new Map<TableCell, TableCell>()
  for (const [td, cell] of cellsOf(table, model)) {
    if (!cell.nestedTables?.length) {
      if (!dirty.has(td)) continue
      const paras = parasOf(td)
      if (paras.join('\n') === cell.paras.join('\n')) continue
      const next = { ...cell, paras }
      delete next.richParas
      edited.set(cell, next)
      continue
    }
    const inner = tablesIn(td)
    const nestedTables = cell.nestedTables.map((nested, i) =>
      inner[i] ? readNestedEdits(inner[i], nested, dirty, parasOf) : nested,
    )
    const own = ownParas(td, cell)
    // the paragraph is one block, so Enter in it is a line break
    const paras = cell.paras.map((text, i) =>
      own[i] && dirty.has(own[i])
        ? (own[i].innerText ?? own[i].textContent ?? '').replace(/\n$/, '')
        : text,
    )
    const typed = paras.map((text, i) => text !== cell.paras[i])
    if (!typed.includes(true) && nestedTables.every((t, i) => t === cell.nestedTables![i])) continue
    const richParas = cell.richParas?.map((para, i) =>
      typed[i] ? { ...para, runs: [{ ...para.runs[0], text: paras[i]! }] } : para,
    )
    edited.set(cell, { ...cell, paras, nestedTables, ...(richParas ? { richParas } : {}) })
  }
  if (!edited.size) return model
  return { ...model, rows: model.rows.map((row) => row.map((cell) => edited.get(cell) ?? cell)) }
}
