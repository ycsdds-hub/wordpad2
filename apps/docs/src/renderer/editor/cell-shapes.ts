/**
 * wordpad2 fork: shapes in table cells survive a save that rewrites the table.
 *
 * The cell model has no place for a shape, so a cell written from the model lost
 * the shape and the text in it. Each cell remembers which cell of the original
 * file it came from, and what the model could not hold is put back from there.
 */
import {
  patchTableCellTexts,
  type Block,
  type TableCell,
  type TableModel,
} from '@genoffice/docx-engine'
import { nestedTextsDiff, patchableCells, sameNameSegments, type PmNode } from './convert'

const DRAWING = /<(?:mc:AlternateContent|w:drawing|w:pict|w:object)[\s>]/
const DRAWING_TAGS = ['mc:AlternateContent', 'w:drawing', 'w:pict', 'w:object']

/** `table:row:cell` in the original file, counting only real w:tc elements */
export function cellOrigin(docxIndex: number | null, row: TableCell[], r: number, cell: TableCell) {
  const c = patchableCells(row).indexOf(cell)
  return docxIndex === null || c < 0 ? null : `${docxIndex}:${r}:${c}`
}

/** where a model cell came from; kept beside the engine's model, not in it */
export const cellOrigins = new WeakMap<TableCell, string>()

type Segment = { start: number; end: number }
const inside = (seg: Segment, others: Segment[]) =>
  others.some((o) => o.start < seg.start && seg.end < o.end)

/** a cell's own paragraphs and direct nested tables, not those inside each other */
function cellParts(tcXml: string) {
  const paras = sameNameSegments(tcXml, 'w:p', 0, tcXml.length)
  const tables = sameNameSegments(tcXml, 'w:tbl', 0, tcXml.length)
  return {
    paras: paras.filter((p) => !inside(p, tables)),
    tables: tables.filter((t) => !inside(t, paras)),
  }
}

/** the drawings of one paragraph that its model runs do not carry */
function unmodeledDrawings(pXml: string, modeled: string[]): string[] {
  if (!DRAWING.test(pXml)) return []
  const found = DRAWING_TAGS.flatMap((tag) => sameNameSegments(pXml, tag, 0, pXml.length))
  return found
    .filter((seg) => !inside(seg, found))
    .sort((a, b) => a.start - b.start)
    .map((seg) => pXml.slice(seg.start, seg.end))
    .filter((xml) => !modeled.some((m) => xml.includes(m) || m.includes(xml)))
}

function restoreCell(tcXml: string, cell: TableCell, origXml: string, orig: TableCell): string {
  const now = cellParts(tcXml)
  const was = cellParts(origXml)
  if (now.paras.length === 0) return tcXml
  const modeled = (orig.richParas ?? []).flatMap((p) =>
    p.runs.flatMap((run) => [run.image?.xml, run.math?.oleXml].filter((x): x is string => !!x)),
  )
  const edits: Array<Segment & { xml: string }> = []

  const lost = new Map<number, string>()
  was.paras.forEach((p, i) => {
    const at = Math.min(i, now.paras.length - 1)
    for (const xml of unmodeledDrawings(origXml.slice(p.start, p.end), modeled))
      if (!tcXml.includes(xml)) lost.set(at, `${lost.get(at) ?? ''}<w:r>${xml}</w:r>`)
  })
  for (const [at, runs] of lost) {
    const { start, end } = now.paras[at]!
    const selfClosed = tcXml.slice(start, end).endsWith('/>')
    edits.push(
      selfClosed
        ? { start: end - 2, end, xml: `>${runs}</w:p>` }
        : { start: end - '</w:p>'.length, end, xml: `${runs}</w:p>` },
    )
  }

  // a nested table is edited only as text, so its own bytes take the edits
  if (now.tables.length === was.tables.length) {
    now.tables.forEach((seg, i) => {
      const model = cell.nestedTables?.[i]
      const origModel = orig.nestedTables?.[i]
      const nestedXml = origXml.slice(was.tables[i]!.start, was.tables[i]!.end)
      if (!model || !origModel || model.rows.length !== origModel.rows.length) return
      if (!DRAWING.test(nestedXml)) return
      const texts = nestedTextsDiff(model, origModel)
      edits.push({ ...seg, xml: texts ? patchTableCellTexts(nestedXml, texts) : nestedXml })
    })
  }

  return edits
    .sort((a, b) => b.start - a.start)
    .reduce((xml, edit) => xml.slice(0, edit.start) + edit.xml + xml.slice(edit.end), tcXml)
}

/**
 * `tableXml` as written from `model`, with the shapes put back. `used` holds the
 * original cells already given out, so a copied cell does not double a shape.
 */
export function keepCellShapes(
  tableXml: string,
  model: TableModel,
  originals: ReadonlyMap<number, Block>,
  used: Set<string>,
): string {
  let out = ''
  let cursor = 0
  sameNameSegments(tableXml, 'w:tr', 0, tableXml.length).forEach((tr, r) => {
    const cells = patchableCells(model.rows[r])
    sameNameSegments(tableXml, 'w:tc', tr.start, tr.end).forEach((tc, c) => {
      const cell = cells[c]
      const origin = cell && cellOrigins.get(cell)
      if (!origin || used.has(origin)) return
      used.add(origin)
      const [index, row, column] = origin.split(':').map(Number) as [number, number, number]
      const original = originals.get(index)
      const xml = original?.originalXml
      const origCell = patchableCells(original?.table?.rows[row])[column]
      if (!xml || !origCell || !DRAWING.test(xml)) return
      const origTr = sameNameSegments(xml, 'w:tr', 0, xml.length)[row]
      const origTc = origTr && sameNameSegments(xml, 'w:tc', origTr.start, origTr.end)[column]
      if (!origTc) return
      const tcXml = tableXml.slice(tc.start, tc.end)
      const origXml = xml.slice(origTc.start, origTc.end)
      out += tableXml.slice(cursor, tc.start) + restoreCell(tcXml, cell, origXml, origCell)
      cursor = tc.end
    })
  })
  return out + tableXml.slice(cursor)
}

/** every cell still stands where it stood in the file: none removed, moved or added */
function cellsInPlace(table: PmNode): boolean {
  return (table.content ?? []).every((row, r) => {
    let last = -1
    return (row.content ?? []).every(({ attrs }) => {
      if (!attrs?.origCell) return !!attrs?.gridGap
      const [index, origRow, column] = String(attrs.origCell).split(':').map(Number)
      const ok = index === table.attrs?.docxIndex && origRow === r && column! > last
      last = column!
      return ok && !attrs.gridGap
    })
  })
}

/** typing into an empty paragraph, or emptying one, is a text edit and not a format change */
export function sameTableFormatting(table: PmNode, current: string): boolean {
  const original = table.attrs?.originalFormatting
  if (original === current) return true
  if (typeof original !== 'string' || !cellsInPlace(table)) return false
  const was = JSON.parse(original) as unknown[][][][]
  const now = JSON.parse(current) as unknown[][][][]
  const onlyText = (styles: unknown) => (styles as string[]).every((style) => style.startsWith('['))
  return (
    was.length === now.length &&
    was.every(
      (row, r) =>
        row.length === now[r]!.length &&
        row.every((cell, c) => {
          const other = now[r]![c]!
          return (
            cell.length === other.length &&
            cell.every((para, p) => {
              const [a, b] = [para, other[p]!] as [unknown[], unknown[]]
              const [x, y] = [a.at(-1), b.at(-1)] as [string[], string[]]
              if (JSON.stringify(a.slice(0, -1)) !== JSON.stringify(b.slice(0, -1))) return false
              if (JSON.stringify(x) === JSON.stringify(y)) return true
              return (x.length === 0 && onlyText(y)) || (y.length === 0 && onlyText(x))
            })
          )
        }),
    )
  )
}
