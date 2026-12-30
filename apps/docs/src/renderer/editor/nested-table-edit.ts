/**
 * wordpad2 fork: typing in the tables inside a cell, at any depth. Upstream made only
 * the cells of the first inner table editable, and only those without a table of their
 * own, so a click deeper down put the caret, and the typing, in the outer cell.
 */
import type { Run, TableCell, TableModel, TableParagraph } from '@genoffice/docx-engine'

/** what a run holds besides text and its look; text typed next to it takes only the look */
const BEYOND_LOOK: ReadonlyArray<keyof Run> = [
  'commentIds',
  'del',
  'fldBeginXml',
  'fldDirty',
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
  'zoteroFieldPart',
]
/** runs drawn as one thing: they stay or go whole */
const isWhole = (run: Run) =>
  BEYOND_LOOK.some(
    (key) => !['commentIds', 'del', 'ins', 'link', 'rPrChange'].includes(key) && run[key],
  )

const lookOf = (run: Run | undefined, text: string): Run => {
  const look = { ...run, text }
  for (const key of BEYOND_LOOK) delete look[key]
  return look
}

/** runs without a seam between texts of the same look */
const joined = (runs: readonly Run[]): Run[] => {
  const out: Run[] = []
  for (const run of runs) {
    const last = out.at(-1)
    const same =
      last &&
      !isWhole(last) &&
      !isWhole(run) &&
      JSON.stringify({ ...last, text: '' }) === JSON.stringify({ ...run, text: '' })
    if (same) out[out.length - 1] = { ...last, text: last.text + run.text }
    else out.push(run)
  }
  return out
}

const BREAK = '\u2029'

/**
 * The paragraphs of a cell after its drawing went from the texts `was` to `now`: the
 * runs before and after the changed place stay as they are, with their look, links and
 * pictures, and what was typed looks like the text it follows.
 */
export function editedParas(
  paras: readonly TableParagraph[],
  was: readonly string[],
  now: readonly string[],
): TableParagraph[] {
  const [old, next] = [was.join(BREAK), now.join(BREAK)]
  const most = Math.min(old.length, next.length)
  let head = 0
  while (head < most && old[head] === next[head]) head++
  let tail = 0
  while (tail < most - head && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail++

  // the drawing may show more than the runs hold (a list mark) or less (a tab), so each
  // drawn place is looked up in the runs of its paragraph
  const placeIn = (at: number): { para: number; at: number } => {
    let para = 0
    while (para < was.length - 1 && at > was[para]!.length) at -= was[para++]!.length + 1
    const drawn = was[para]!
    const text = paras[para]!.runs.map((run) => run.text).join('')
    const mark = drawn.length - text.length
    if (mark >= 0 && drawn.endsWith(text)) return { para, at: Math.max(0, at - mark) }
    let real = 0
    for (let i = 0; i < at && real < text.length; i++) {
      const found = text.indexOf(drawn[i]!, real)
      if (found >= 0) real = found + 1
    }
    return { para, at: at >= drawn.length ? text.length : real }
  }
  const from = placeIn(head)
  const to = placeIn(old.length - tail)

  const before: Run[] = []
  let left: Run | undefined
  let at = 0
  for (const run of paras[from.para]!.runs) {
    const end = at + run.text.length
    if (end <= from.at) before.push((left = run))
    else if (at < from.at && !isWhole(run))
      before.push((left = { ...run, text: run.text.slice(0, from.at - at) }))
    at = end
  }
  const after: Run[] = []
  let right: Run | undefined
  at = 0
  for (const run of paras[to.para]!.runs) {
    const end = at + run.text.length
    const kept =
      at >= to.at
        ? run
        : end > to.at && !isWhole(run)
          ? { ...run, text: run.text.slice(to.at - at) }
          : null
    // a run without text at the very place was already kept before it
    if (kept && !(from.para === to.para && before.includes(run))) {
      after.push(kept)
      right ??= kept
    }
    at = end
  }

  const texts = next.slice(head, next.length - tail).split(BREAK)
  const typed = lookOf(left ?? right ?? paras[from.para]!.runs[0], '')
  // inside a link the typing belongs to it
  if (left?.link && right?.link && left.link.href === right.link.href) typed.link = left.link
  const middle = texts.map((text) => (text ? [{ ...typed, text }] : []))
  middle[0]!.unshift(...before)
  middle[middle.length - 1]!.push(...after)
  return [
    ...paras.slice(0, from.para),
    ...middle.map((runs, i) => ({
      ...paras[i === 0 ? from.para : to.para]!,
      runs: runs.length ? joined(runs) : [{ ...typed, text: '' }],
    })),
    ...paras.slice(to.para + 1),
  ]
}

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

/** `cell` after the drawing of its `count` paragraphs from `first` went from `was` to `now` */
function editedCell(
  cell: TableCell,
  was: readonly string[],
  now: readonly string[],
  first: number,
  count: number,
): TableCell {
  const put = <T>(all: readonly T[], part: readonly T[]) => [
    ...all.slice(0, first),
    ...part,
    ...all.slice(first + count),
  ]
  const rich = cell.richParas
  if (rich?.length !== cell.paras.length || was.length !== count) {
    const next = { ...cell, paras: put(cell.paras, now) }
    delete next.richParas
    return next
  }
  const edited = editedParas(rich.slice(first, first + count), was, now)
  return {
    ...cell,
    paras: put(
      cell.paras,
      edited.map((para) => para.runs.map((run) => run.text).join('')),
    ),
    richParas: put(rich, edited),
  }
}

export function setNestedEditable(table: HTMLElement, model: TableModel, editable: boolean): void {
  const set = (el: HTMLElement, on: boolean) =>
    el.setAttribute('contenteditable', on ? 'true' : 'false')
  for (const [td, cell] of cellsOf(table, model)) {
    if (td.hasAttribute('data-odt-protected-cell')) continue
    set(td, editable && !cell.nestedTables?.length)
    if (!cell.nestedTables?.length) continue
    ownParas(td, cell).forEach((el) => set(el, editable))
    const inner = tablesIn(td)
    cell.nestedTables.forEach((nested, i) => {
      if (inner[i]) setNestedEditable(inner[i], nested, editable)
    })
  }
}

/** the texts drawn in an editable element: a cell, or one paragraph beside a deeper table */
export const drawnTexts = (el: HTMLElement, parasOf: (td: HTMLElement) => string[]): string[] =>
  el.tagName === 'TD'
    ? parasOf(el)
    : // the paragraph is one block, so Enter in it is a line break
      [(el.innerText ?? el.textContent ?? '').replace(/\n$/, '')]

/**
 * `model` with what was typed in its drawing; the same object when nothing changed.
 * `typedIn` holds the elements typed in, with their texts before the first change (none
 * when unknown) and after each: two changes in one cell must not join the looks between.
 */
export function readNestedEdits(
  table: HTMLElement,
  model: TableModel,
  typedIn: ReadonlyMap<Element, string[][]>,
  parasOf: (td: HTMLElement) => string[],
): TableModel {
  const edited = new Map<TableCell, TableCell>()
  for (const [td, cell] of cellsOf(table, model)) {
    let next = cell
    const take = (el: HTMLElement, first: number, count: number) => {
      const steps = typedIn.get(el)
      if (!steps) return
      let was = steps[0]?.length ? steps[0] : cell.paras.slice(first, first + count)
      let size = count
      for (const now of [...steps.slice(1), drawnTexts(el, parasOf)]) {
        if (was.join(BREAK) !== now.join(BREAK)) {
          next = editedCell(next, was, now, first, size)
          size = now.length
        }
        was = now
      }
    }
    if (cell.nestedTables?.length) {
      ownParas(td, cell).forEach((el, i) => take(el, i, 1))
      const inner = tablesIn(td)
      const nestedTables = cell.nestedTables.map((nested, i) =>
        inner[i] ? readNestedEdits(inner[i], nested, typedIn, parasOf) : nested,
      )
      if (nestedTables.some((t, i) => t !== cell.nestedTables![i])) next = { ...next, nestedTables }
    } else take(td, 0, cell.paras.length)
    if (next !== cell) edited.set(cell, next)
  }
  if (!edited.size) return model
  return { ...model, rows: model.rows.map((row) => row.map((cell) => edited.get(cell) ?? cell)) }
}
