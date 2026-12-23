/**
 * wordpad2 fork: a calculation table (계산표) in a Hangul document is an ordinary table. A formula
 * Hancom's own table formulas can say is that formula field, which Hangul recalculates too. Any
 * other formula, and a value its shown text does not give, stays in the memo of a click-here field
 * named CALC_FIELD around the text, which the engine and Hangul both keep.
 */

/** Event fired on the editor frame window when a table is to open as a sheet. */
export const CALC_OPEN_EVENT = 'ieum:calc-open'
export const CALC_COMMAND = 'ext:ieum-calc-table'
export const CALC_FIELD = 'wp-calc'

const parse = (value) => (typeof value === 'string' ? JSON.parse(value) : value)

/** how the engine says that a paragraph has no such control */
const NO_CONTROL = '범위 초과'

export const isCalcField = (field) => field?.name === CALC_FIELD

const cellFields = (doc, table) => {
  const byCell = new Map()
  for (const field of parse(doc.getFieldList())) {
    const { sectionIndex, paraIndex, path } = field.location ?? {}
    if (sectionIndex !== table.sec || paraIndex !== table.para) continue
    if (path?.[0]?.type !== 'cell' || path[0].controlIndex !== table.control) continue
    const cell = path[0].cellIndex
    byCell.set(cell, [...(byCell.get(cell) ?? []), field])
  }
  return byCell
}

const linesOf = (doc, { sec, para, control }, cell) =>
  Array.from({ length: doc.getCellParagraphCount(sec, para, control, cell) }, (_, k) =>
    doc.getTextInCell(
      sec,
      para,
      control,
      cell,
      k,
      0,
      doc.getCellParagraphLength(sec, para, control, cell, k),
    ),
  )

/** the size of a table of single cells, listed row by row; null for any other */
function plainGrid(doc, { sec, para, control }) {
  let dims
  try {
    dims = parse(doc.getTableDimensions(sec, para, control))
  } catch {
    return null // a picture, a text box
  }
  const { rowCount: height, colCount: width, cellCount } = dims
  if (cellCount !== height * width) return null
  for (let cell = 0; cell < cellCount; cell++) {
    const info = parse(doc.getCellInfo(sec, para, control, cell))
    if (info.row !== Math.floor(cell / width) || info.col !== cell % width) return null
  }
  return { height, width }
}

/** whether a cell paragraph has more controls (a picture, a table) than the `count` fields it holds */
function holdsMore(doc, { sec, para, control }, cell, k, count) {
  const path = [
    { controlIndex: control, cellIndex: cell, cellParaIndex: k },
    { controlIndex: count, cellIndex: 0, cellParaIndex: 0 },
  ]
  try {
    doc.getTableDimensionsByPath(sec, para, JSON.stringify(path))
    return true
  } catch (error) {
    return !String(error).includes(NO_CONTROL)
  }
}

/**
 * The cells of a table, each `{ text }` with the `formula`, `format` and last result (`shown`) of a
 * Hancom formula or the `calc` kept in a click-here field. Null for a table a sheet cannot stand for: merged cells, an
 * object in a cell, a field of another kind.
 */
export function readCalcTable(doc, table) {
  const size = plainGrid(doc, table)
  if (!size) return null
  const fields = cellFields(doc, table)
  const rows = []
  for (let r = 0; r < size.height; r++) {
    rows.push([])
    for (let c = 0; c < size.width; c++) {
      const cell = r * size.width + c
      const lines = linesOf(doc, table, cell)
      const text = lines.join('\n')
      const held = fields.get(cell) ?? []
      const inLine = (k) => held.filter((f) => f.location.path[0].paraIndex === k).length
      if (lines.some((_, k) => holdsMore(doc, table, cell, k, inLine(k)))) return null
      if (held.length > 1) return null
      const [field] = held
      if (!field) rows[r].push({ text })
      else if (isCalcField(field))
        rows[r].push({ text, calc: parse(doc.getClickHereProps(field.fieldId)).memo })
      else if (field.fieldType === 'formula') {
        const [formula, format = '', shown = ''] = String(field.command).split(/\?\?|;;/)
        rows[r].push({ text, formula, format, shown })
      } else return null
    }
  }
  return rows
}

/** empties a cell with its field: text deleted inside a field would leave the field behind */
function clearCell(doc, { sec, para, control }, cell) {
  const count = doc.getCellParagraphCount(sec, para, control, cell)
  const end = doc.getCellParagraphLength(sec, para, control, cell, count - 1)
  doc.splitParagraphInCell(sec, para, control, cell, count - 1, end)
  doc.splitParagraphInCell(sec, para, control, cell, 0, 0)
  doc.deleteRangeInCell(sec, para, control, cell, 0, 0, count + 1, 0)
}

function writeText(doc, { sec, para, control }, cell, text) {
  text.split('\n').forEach((line, k, lines) => {
    if (line) doc.insertTextInCell(sec, para, control, cell, k, 0, line)
    if (k < lines.length - 1)
      doc.splitParagraphInCell(sec, para, control, cell, k, [...line].length)
  })
}

function keepInField(doc, table, cell, { text, calc }) {
  const { sec, para, control } = table
  clearCell(doc, table, cell)
  const made = parse(
    doc.insertClickHereFieldInCell(
      sec,
      para,
      control,
      cell,
      0,
      0,
      false,
      '',
      calc,
      CALC_FIELD,
      false,
    ),
  )
  if (!made.ok) throw new Error(made.error ?? 'the field was not made')
  doc.setFieldValue(made.fieldId, text)
}

/**
 * Makes the table hold `rows` (cells of readCalcTable; one with a formula Hancom has carries `calc`
 * too, for when Hancom's result reads otherwise). Rows and columns come and go at the end. Without
 * `table` a new one is made at `at`. Returns the table.
 */
export function writeCalcTable(doc, { table, at, rows, changed }) {
  const height = rows.length
  const width = rows[0].length
  if (table) {
    const { sec, para, control } = table
    const size = plainGrid(doc, table)
    for (let r = size.height; r < height; r++) doc.insertTableRow(sec, para, control, r - 1, true)
    for (let r = size.height; r > height; r--) doc.deleteTableRow(sec, para, control, r - 1)
    for (let c = size.width; c < width; c++) doc.insertTableColumn(sec, para, control, c - 1, true)
    for (let c = size.width; c > width; c--) doc.deleteTableColumn(sec, para, control, c - 1)
  } else {
    let { para, offset } = at
    if (at.after) {
      // behind the table or box the caret is in, on a line of its own
      doc.splitParagraph(at.sec, para, doc.getParagraphLength(at.sec, para))
      para += 1
      offset = 0
    }
    const made = parse(doc.createTable(at.sec, para, offset, height, width))
    table = { sec: at.sec, para: made.paraIdx, control: made.controlIdx }
  }
  const places = rows.flatMap((row, r) =>
    row.flatMap((cell, c) => (changed(r, c) ? [{ ...cell, cell: r * width + c }] : [])),
  )
  // every value first, so that each formula reads its cells as the sheet showed them
  for (const { cell, text } of places) {
    clearCell(doc, table, cell)
    writeText(doc, table, cell, text)
  }
  for (const place of places) {
    if (!place.calc) continue
    let text = null
    if (place.formula)
      try {
        const { sec, para, control } = table
        text = parse(
          doc.setTableCellFormula(sec, para, control, place.cell, place.formula, place.format),
        ).text
      } catch {
        // not a formula of Hancom's
      }
    if (text !== place.text) keepInField(doc, table, place.cell, place)
  }
  return table
}

/** the caret's table, or where a new one goes; null in a header, a footer or a note */
export function placeOf(cursor) {
  if (cursor.isInHeaderFooter?.() || cursor.isInFootnote?.()) return null
  if (cursor.isInTableObjectSelection?.()) {
    const ref = cursor.getSelectedTableRef()
    const at = { sec: ref.sec, para: ref.ppi, offset: 0, after: true }
    return { at, table: ref.cellPath?.length > 1 ? null : { ...at, control: ref.ci } }
  }
  const p = cursor.getPosition()
  const inside = Number.isInteger(p.parentParaIndex)
  const at = {
    sec: p.sectionIndex,
    para: inside ? p.parentParaIndex : p.paragraphIndex,
    offset: p.charOffset,
    after: inside,
  }
  const inCell = inside && !p.isTextBox && !(p.cellPath?.length > 1)
  return { at, table: inCell ? { sec: at.sec, para: at.para, control: p.controlIndex } : null }
}

const BUTTON_ID = 'ieum-calc-table'
let stop = null

/**
 * The command (the Table menu, the button after the toolbar's 표) and the double click. Each fires
 * CALC_OPEN_EVENT with `{ at, table, rows, clicked }`; `rows` is null for a new table. A double
 * click fires only on a table that has formulas.
 */
export function installCalcTable(host, label) {
  const { automation } = host
  const open = (services, params) => {
    const place = placeOf(services.getInputHandler().cursor)
    if (!place) return
    const rows = place.table && host.read((doc) => readCalcTable(doc, place.table))
    const clicked = params?.clicked === true
    if (clicked && !rows?.flat().some((cell) => cell.formula || cell.calc)) return
    globalThis.dispatchEvent(
      new CustomEvent(CALC_OPEN_EVENT, {
        detail: { at: place.at, table: rows && place.table, rows, clicked },
      }),
    )
  }
  stop?.()
  try {
    automation.unregisterCommand?.(CALC_COMMAND)
  } catch {
    // the first time
  }
  automation.registerCommand({
    id: CALC_COMMAND,
    label,
    canExecute: (ctx) => ctx.hasDocument && !ctx.isFormMode,
    execute: open,
  })
  automation.addMenuItem({ menuId: 'table', commandId: CALC_COMMAND, position: 'top' })

  const page = globalThis.document
  const onDoubleClick = (event) => {
    if (event.defaultPrevented || !event.target.closest?.('#scroll-container')) return
    automation.execute(CALC_COMMAND, { clicked: true })
  }
  page.addEventListener('dblclick', onDoubleClick)
  const table = page.querySelector('.tb-btn[data-cmd="table:create"]')
  const button = page.createElement('button')
  button.id = BUTTON_ID
  button.className = 'tb-btn'
  button.title = label
  const icon = page.createElement('span')
  icon.className = 'tb-sprite icon-table'
  const text = page.createElement('span')
  text.className = 'tb-label'
  text.textContent = label
  button.append(icon, text)
  // the caret stays in the page
  button.addEventListener('mousedown', (event) => event.preventDefault())
  button.addEventListener('click', () => automation.execute(CALC_COMMAND))
  table?.after(button)
  stop = () => {
    page.removeEventListener('dblclick', onDoubleClick)
    button.remove()
  }
  return { ok: true }
}
