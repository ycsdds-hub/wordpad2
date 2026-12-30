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
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import {
  hostParasPatchedXml,
  nestedTextsDiff,
  patchableCells,
  sameNameSegments,
  type PmNode,
} from './convert'

const DRAWING = /<(?:mc:AlternateContent|w:drawing|w:pict|w:object)[\s>]/
const DRAWING_TAGS = ['mc:AlternateContent', 'w:drawing', 'w:pict', 'w:object']

/**
 * `table:row:cell` in the original file, counting only real w:tc elements. A merged
 * cell lists all of its cells, each later one with `@` the paragraph it starts at.
 */
export function cellOrigin(docxIndex: number | null, row: TableCell[], r: number, cell: TableCell) {
  const c = patchableCells(row).indexOf(cell)
  return docxIndex === null || c < 0 ? null : `${docxIndex}:${r}:${c}`
}

/** the origins of a cell made of these cells, in the order their content is joined */
export function mergedOrigin(cells: readonly ProseMirrorNode[]): string | null {
  const origins: string[] = []
  let paras = 0
  cells.forEach((cell) => {
    let own = 0
    cell.forEach((child) => {
      if (child.isTextblock) own++
    })
    // an empty cell adds no paragraph, so its shape goes to the one before
    const empty = cell.childCount === 1 && own === 1 && cell.firstChild!.childCount === 0
    const start = empty ? Math.max(0, paras - 1) : paras
    for (const origin of String(cell.attrs.origCell ?? '').split(' ')) {
      const [place, at] = origin.split('@')
      if (place) origins.push(`${place}@${start + (Number(at) || 0)}`)
    }
    if (!empty) paras += own
  })
  return origins.join(' ') || null
}

type CellSource = { xml: string; cell: TableCell; firstId?: number }
/** the shapes and tables drawn in a cell, which no clipboard HTML can carry, and where */
type DrawnNodes = Array<{ at: number; node: unknown }>
/** a copied cell in a form that any document can take */
export interface PortableCell {
  origCell: string
  sources: Array<[key: string, source: CellSource]>
  drawn: DrawnNodes
}
const DRAWN = ['docCellBoxes', 'docNestedTable']

/** the cells of the open file, by docxIndex */
let fileBlocks: ReadonlyMap<number, Block> = new Map()

/**
 * Copied cells, by the key their pasted copy has in `origCell`. The clipboard holds
 * only the key: the file may be saved without the shape before it is pasted, and a
 * web page must not be able to put XML of its own into a document.
 */
const copiedCells = new Map<string, CellSource>()
/** by the whole `origCell` of a copied cell */
const copiedDrawn = new Map<string, DrawnNodes>()
/** what the last copy, here or in another tab, offers to every document */
let portableCells: PortableCell[] = []

const PART_REF = /\b(?:r:\w+|o:relid)=\\?"[^"]+"/g

function admit(cells: PortableCell[]): void {
  for (const { origCell, sources, drawn } of cells) {
    for (const [key, source] of sources) copiedCells.set(key, source)
    copiedDrawn.set(origCell, drawn)
  }
}

/** another document is open: its file has none of the parts the copied cells refer to */
export function forgetCopiedShapes(): void {
  copiedCells.clear()
  copiedDrawn.clear()
  admit(portableCells)
}

/** the cells copied last here: this document keeps the full ones, the next one opened gets these */
export function offerPortableCells(cells: PortableCell[]): void {
  portableCells = cells
}

/** the cells copied last in another tab */
export function takePortableCells(cells: PortableCell[]): void {
  portableCells = cells
  admit(cells)
}

/** the file as opened or just saved; a save drops the parts nothing refers to any more */
export function setShapeSource(blocks: readonly Block[]): void {
  fileBlocks = new Map(
    blocks.flatMap((b) => (b.hidden || b.docxIndex === null ? [] : [[b.docxIndex, b] as const])),
  )
  if (!copiedCells.size) return
  const kept = new Set(blocks.flatMap((block) => block.originalXml?.match(PART_REF) ?? []))
  for (const [key, { xml }] of copiedCells)
    if (!(xml.match(PART_REF) ?? []).every((ref) => kept.has(ref))) copiedCells.delete(key)
}

const mapOrigins = (origins: unknown, map: (place: string) => string | null) =>
  String(origins ?? '')
    .split(' ')
    .flatMap((origin) => {
      const [place, at] = origin.split('@')
      const to = place ? map(place) : null
      return to ? [at === undefined ? to : `${to}@${at}`] : []
    })
    .join(' ') || null

const newKey = (source: CellSource) => {
  const key = `clip-${crypto.randomUUID()}`
  copiedCells.set(key, source)
  return key
}

export const isCopiedOrigin = (origins: unknown) => String(origins ?? '').startsWith('clip-')

/** the key a pasted cell brings, unless this window does not know it */
export function copiedOrigin(origins: string | null): string | null {
  return mapOrigins(origins, (place) => (copiedCells.has(place) ? place : null))
}

/** what a shape's XML may use from the root element of the file it leaves */
const NAMESPACES: Record<string, string> = {
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  mc: 'http://schemas.openxmlformats.org/markup-compatibility/2006',
  o: 'urn:schemas-microsoft-com:office:office',
  pic: 'http://schemas.openxmlformats.org/drawingml/2006/picture',
  v: 'urn:schemas-microsoft-com:vml',
  w: 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  w10: 'urn:schemas-microsoft-com:office:word',
  w14: 'http://schemas.microsoft.com/office/word/2010/wordml',
  w15: 'http://schemas.microsoft.com/office/word/2012/wordml',
  wp: 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  wp14: 'http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing',
  wpc: 'http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas',
  wpg: 'http://schemas.microsoft.com/office/word/2010/wordprocessingGroup',
  wps: 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape',
}

/** a shape for another file, or null when it needs a part or a note of its own file */
function portableDrawing(xml: string): string | null {
  if (xml.search(PART_REF) >= 0) return null
  if (/<w:(?:footnote|endnote|comment|annotation)\w*[\s/>]/.test(xml)) return null
  const used = new Set(
    [...xml.matchAll(/<([a-z]\w*):|\s([a-z]\w*):\w+="|\bRequires="([^"]+)"/gi)].flatMap((m) =>
      (m[1] ?? m[2] ?? m[3]!).split(' '),
    ),
  )
  used.delete('xmlns')
  used.delete('xml')
  let declared = ''
  const head = xml.slice(0, xml.indexOf('>'))
  for (const prefix of used) {
    if (head.includes(`xmlns:${prefix}=`)) continue
    if (NAMESPACES[prefix]) declared += ` xmlns:${prefix}="${NAMESPACES[prefix]}"`
    else if (!xml.includes(`xmlns:${prefix}=`)) return null
  }
  return (
    xml
      // the numbers of lists are the other file's
      .replace(/<w:numPr>.*?<\/w:numPr>/gs, '')
      .replace(/^<[\w:]+/, (tag) => tag + declared)
  )
}

/** only the shapes of a cell, in paragraphs that stand where theirs stood */
function portableSource({ xml, cell }: CellSource): CellSource | null {
  const parts = cellParts(xml)
  if (parts.tables.some((t) => DRAWING.test(xml.slice(t.start, t.end)))) return null
  let out = ''
  for (const p of parts.paras) {
    const drawings = unmodeledDrawings(xml.slice(p.start, p.end), modeledDrawings(cell))
    const portable = drawings.map(portableDrawing)
    if (portable.includes(null)) return null
    out += `<w:p>${portable.map((drawing) => `<w:r>${drawing}</w:r>`).join('')}</w:p>`
  }
  return { xml: `<w:tc>${out}</w:tc>`, cell: { paras: [] } as unknown as TableCell }
}

/** a cell on its way to the clipboard, and what other documents get of it */
export function copiedCell(cell: ProseMirrorNode): {
  cell: ProseMirrorNode
  portable: PortableCell | null
} {
  const drawn: DrawnNodes = []
  cell.forEach((node, _offset, at) => {
    if (DRAWN.includes(node.type.name)) drawn.push({ at, node: node.toJSON() })
  })
  const sources: PortableCell['sources'] = []
  const keep = (source: CellSource) => {
    const key = newKey(source)
    sources.push([key, source])
    return key
  }
  const origCell =
    mapOrigins(cell.attrs.origCell, (place) => {
      const source = originalCell(place, fileBlocks)
      return source && DRAWING.test(source.xml) ? keep(source) : null
    }) ?? (drawn.length ? keep({ xml: '', cell: { paras: [] } as unknown as TableCell }) : null)
  if (origCell === cell.attrs.origCell) return { cell, portable: null }
  if (origCell) copiedDrawn.set(origCell, drawn)
  const anywhere = sources.map(([key, source]) => [key, portableSource(source)] as const)
  return {
    cell: cell.type.create({ ...cell.attrs, origCell }, cell.content, cell.marks),
    portable:
      origCell &&
      JSON.stringify(drawn).search(PART_REF) < 0 &&
      anywhere.every((entry): entry is [string, CellSource] => entry[1] !== null)
        ? { origCell, sources: anywhere, drawn }
        : null,
  }
}

/** a cell from the clipboard: its shapes and tables are drawn again, the shapes with new ids */
export function pastedCell(cell: ProseMirrorNode): ProseMirrorNode {
  if (!isCopiedOrigin(cell.attrs.origCell)) return cell
  const origCell = mapOrigins(cell.attrs.origCell, (place) => {
    const source = copiedCells.get(place)
    // below 2^31, and far above the small numbers files use
    const firstId = 1_000_000_000 + Math.floor(Math.random() * 1_000_000_000)
    return source ? newKey({ ...source, firstId }) : null
  })
  const content: ProseMirrorNode[] = []
  cell.forEach((node) => content.push(node))
  if (origCell && !content.some((node) => DRAWN.includes(node.type.name)))
    for (const { at, node } of copiedDrawn.get(String(cell.attrs.origCell)) ?? [])
      content.splice(Math.min(at, content.length), 0, cell.type.schema.nodeFromJSON(node))
  return cell.type.create({ ...cell.attrs, origCell }, content, cell.marks)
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

/** the drawings the model of a cell does carry */
const modeledDrawings = (cell: TableCell) =>
  (cell.richParas ?? []).flatMap((p) =>
    p.runs.flatMap((run) => [run.image?.xml, run.math?.oleXml].filter((x): x is string => !!x)),
  )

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

interface Source extends CellSource {
  /** the paragraph and the nested table of the written cell where its own begin */
  para: number
  table: number | null
}

/** `written` is the cell before any shape was put back */
function restoreCell(tcXml: string, written: string, cell: TableCell, source: Source): string {
  const { xml: origXml, cell: orig } = source
  const now = cellParts(tcXml)
  const was = cellParts(origXml)
  if (now.paras.length === 0) return tcXml
  const modeled = modeledDrawings(orig)
  const edits: Array<Segment & { xml: string }> = []

  const lost = new Map<number, string>()
  let id = source.firstId
  const withOwnId = (xml: string) =>
    id === undefined
      ? xml
      : xml.replace(/(<wp:docPr\b[^>]*?\sid=")\d+/g, (_all, head) => `${head}${id!++}`)
  was.paras.forEach((p, i) => {
    const at = Math.min(source.para + i, now.paras.length - 1)
    for (const xml of unmodeledDrawings(origXml.slice(p.start, p.end), modeled))
      if (!written.includes(xml)) lost.set(at, `${lost.get(at) ?? ''}<w:r>${withOwnId(xml)}</w:r>`)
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
  if (source.table !== null) {
    const first = source.table
    was.tables.forEach((_, i) => {
      const seg = now.tables[first + i]!
      const model = cell.nestedTables?.[first + i]
      const origModel = orig.nestedTables?.[i]
      const nestedXml = origXml.slice(was.tables[i]!.start, was.tables[i]!.end)
      if (!model || !origModel || model.rows.length !== origModel.rows.length) return
      if (!DRAWING.test(nestedXml)) return
      const texts = nestedTextsDiff(model, origModel)
      const own = hostParasPatchedXml(nestedXml, model, origModel)
      if (own?.xml === null) return
      const xml = own?.xml ?? nestedXml
      edits.push({ ...seg, xml: texts ? patchTableCellTexts(xml, texts) : xml })
    })
  }

  return edits
    .sort((a, b) => b.start - a.start)
    .reduce((xml, edit) => xml.slice(0, edit.start) + edit.xml + xml.slice(edit.end), tcXml)
}

function originalCell(place: string, originals: ReadonlyMap<number, Block>): CellSource | null {
  if (isCopiedOrigin(place)) return copiedCells.get(place) ?? null
  const [index, row, column] = place.split(':').map(Number) as [number, number, number]
  const original = originals.get(index)
  const xml = original?.originalXml
  const cell = patchableCells(original?.table?.rows[row])[column]
  if (!xml || !cell) return null
  const tr = sameNameSegments(xml, 'w:tr', 0, xml.length)[row]
  const tc = tr && sameNameSegments(xml, 'w:tc', tr.start, tr.end)[column]
  return tc ? { xml: xml.slice(tc.start, tc.end), cell } : null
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
      const origins = cell && cellOrigins.get(cell)
      if (!origins) return
      const sources: Source[] = []
      let tables = 0
      for (const origin of origins.split(' ')) {
        const [place, para] = origin.split('@') as [string, string?]
        if (used.has(place)) continue
        used.add(place)
        const source = originalCell(place, originals)
        if (!source) continue
        sources.push({ ...source, para: Number(para) || 0, table: tables })
        tables += cellParts(source.xml).tables.length
      }
      if (!sources.some((source) => DRAWING.test(source.xml))) return
      const written = tableXml.slice(tc.start, tc.end)
      const aligned = cellParts(written).tables.length === tables
      out +=
        tableXml.slice(cursor, tc.start) +
        sources.reduce(
          (xml, source) =>
            restoreCell(xml, written, cell, aligned ? source : { ...source, table: null }),
          written,
        )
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
