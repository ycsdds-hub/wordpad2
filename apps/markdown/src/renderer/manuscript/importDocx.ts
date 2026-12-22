// wordpad2 fork: a Word document as a new part of the manuscript (wordpad src/export/importDocx.ts).
// The app's own document engine reads the file; headings cut it into chapters, and what Markdown
// cannot hold is counted and told.
import { Editor } from '@tiptap/core'
import type { JSONContent } from '@tiptap/core'
import {
  ommlToLatex,
  parseDocx,
  type Block,
  type ParsedDoc,
  type Run,
  type TableModel,
} from '@genoffice/docx-engine'
import { imageAlt, kindOfMime, type ImageWrap, type ProjectStore } from '@wordpad2/manuscript'
import { MAX_PASTED_IMAGE_BYTES } from '../../shared/ipc'
import { buildExtensions } from '../editor/extensions'
import { savePastedPicture } from './drawings'
import { asPng } from './pastePictures'

/** what a chapter cannot hold, with how many there were */
export interface Lost {
  pictures: number
  /** charts, shapes, embedded objects, equations that cannot be written as LaTeX */
  objects: number
  comments: number
}
interface Picture {
  dataUrl: string
  width: number | null
  wrap: ImageWrap
}
export interface ReadChapter {
  title: string
  content: JSONContent[]
}
export interface ReadDocx {
  chapters: ReadChapter[]
  /** an image node's src is its place in here until the pictures are saved */
  pictures: Picture[]
  lost: Lost
  /** the document had tracked changes: they are read as accepted */
  revisions: boolean
}

const WRAPS: Record<string, ImageWrap> = {
  'square-left': 'square-left',
  'square-right': 'square-right',
  'tight-left': 'tight-left',
  'tight-right': 'tight-right',
  'through-left': 'tight-left',
  'through-right': 'tight-right',
  topBottom: 'top-bottom',
  behind: 'behind',
  front: 'front',
}

interface Reading {
  parsed: ParsedDoc
  out: ReadDocx
  /** the open chapter's notes, in the order they are cited */
  notes: JSONContent[]
}

const paragraph = (content: JSONContent[]): JSONContent => ({ type: 'paragraph', content })

function pictureNode(
  cx: Reading,
  dataUrl: string | undefined,
  width: number | undefined,
  wrap: ImageWrap,
): JSONContent[] {
  if (!dataUrl) {
    cx.out.lost.pictures++
    return []
  }
  const shown = width ? Math.round(width) : null
  cx.out.pictures.push({ dataUrl, width: shown, wrap })
  return [{ type: 'image', attrs: { src: String(cx.out.pictures.length - 1), alt: null } }]
}

function noteReference(cx: Reading, ref: NonNullable<Run['noteRef']>): JSONContent[] {
  const list = ref.kind === 'footnote' ? cx.parsed.footnotes : cx.parsed.endnotes
  const note = list.find((n) => n.id === ref.id)
  if (!note) return []
  const label = String(cx.notes.length + 1)
  const paras = note.richParas?.map((runs) => runs.filter((r) => !r.del)) ?? [[{ text: note.text }]]
  const content = paras.map((runs) => paragraph(inline(cx, runs))).filter((p) => p.content?.length)
  cx.notes.push({
    type: 'footnoteDefinition',
    attrs: { label },
    content: content.length ? content : [{ type: 'paragraph' }],
  })
  return [{ type: 'footnoteReference', attrs: { label } }]
}

/** runs as inline nodes: neighbours that look the same are one text, and no mark starts or ends on a space */
function inline(cx: Reading, runs: readonly Run[], plain = false): JSONContent[] {
  const out: JSONContent[] = []
  const texts: { text: string; marks: NonNullable<JSONContent['marks']> }[] = []
  const flush = () => {
    for (const { text, marks } of texts.splice(0)) {
      const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(text)!
      const put = (part: string, on: typeof marks) =>
        part && out.push({ type: 'text', text: part, ...(on.length ? { marks: on } : {}) })
      put(before!, [])
      put(core!, marks)
      put(after!, [])
    }
  }
  for (const run of runs) {
    if (run.del || run.ins) cx.out.revisions = true
    if (run.del || (run.vanish && !run.noteRef)) continue
    if (run.noteRef || run.math || run.image) {
      flush()
      if (run.noteRef) out.push(...noteReference(cx, run.noteRef))
      else if (run.math) out.push(...equation(cx, run.math.omml, 'inlineMath'))
      else {
        const image = run.image!
        const wrap = image.wrap ? (WRAPS[image.wrap] ?? 'inline') : 'with-text'
        out.push(...pictureNode(cx, image.dataUrl, image.widthPx, wrap))
      }
      continue
    }
    const marks: NonNullable<JSONContent['marks']> = []
    const href = run.link?.href
    if (href && /^(https?|mailto):/i.test(href)) marks.push({ type: 'link', attrs: { href } })
    if (run.bold && !plain) marks.push({ type: 'bold' })
    if (run.italic) marks.push({ type: 'italic' })
    if (run.strike) marks.push({ type: 'strike' })
    const text = (run.caps === 'all' ? run.text.toUpperCase() : run.text).replace(/[\f\r]/g, '')
    text.split('\n').forEach((line, i) => {
      if (i > 0) {
        flush()
        out.push({ type: 'hardBreak' })
      }
      if (!line) return
      const last = texts[texts.length - 1]
      if (last && JSON.stringify(last.marks) === JSON.stringify(marks)) last.text += line
      else texts.push({ text: line, marks })
    })
  }
  flush()
  while (out[out.length - 1]?.type === 'hardBreak') out.pop()
  return out
}

function equation(cx: Reading, omml: string | undefined, type: string): JSONContent[] {
  const latex = omml ? ommlToLatex(omml) : null
  if (latex) return [{ type, attrs: { latex } }]
  cx.out.lost.objects++
  return []
}

/** the grid of a table; Markdown has no joined cells, so what a joined one covers stays empty */
function table(cx: Reading, model: TableModel): JSONContent[] {
  const rows = model.rows.map((cells) =>
    cells.flatMap((cell) => {
      const covered = cell.vMerge === 'continue' || cell.hMerge === 'continue' || cell.gridGap
      const content: JSONContent[] = []
      const add = (nodes: JSONContent[]) => {
        if (content.length && nodes.length) content.push({ type: 'hardBreak' })
        content.push(...nodes)
      }
      if (!covered) {
        const paras = cell.richParas ?? cell.paras.map((text) => ({ runs: [{ text }] }))
        for (const p of paras) add(inline(cx, p.runs))
        // a table in a cell keeps its words
        for (const inner of cell.nestedTables ?? [])
          for (const row of inner.rows)
            for (const c of row) for (const text of c.paras) add(inline(cx, [{ text }]))
      }
      return [content, ...Array.from({ length: (cell.colSpan ?? 1) - 1 }, () => [])]
    }),
  )
  const width = Math.max(0, ...rows.map((r) => r.length))
  if (!width) return []
  return [
    {
      type: 'table',
      content: rows.map((cells, i) => ({
        type: 'tableRow',
        content: Array.from({ length: width }, (_, c) => ({
          type: i === 0 ? 'tableHeader' : 'tableCell',
          content: [paragraph(cells[c] ?? [])],
        })),
      })),
    },
  ]
}

function passthrough(cx: Reading, block: Block): JSONContent[] {
  const field = block.fieldDisplay
  if (block.hidden || block.invisibleMarker || block.label === 'Hidden paragraph') return []
  // the contents table is made anew at export
  if (field?.kind === 'pageBreak' || field?.kind === 'tocLine' || block.label === 'Page break')
    return []
  if (field?.kind === 'text')
    return [paragraph(inline(cx, field.runs ?? [{ text: field.left ?? '' }]))]
  if (block.formulaDisplay || block.label === 'Equation')
    return equation(cx, block.formulaDisplay?.omml, 'blockMath')
  const words = block.strayRuns?.length ? inline(cx, block.strayRuns) : []
  const boxed = (block.textboxes ?? []).flatMap((box) =>
    (box.paras ?? []).map((p) => paragraph(inline(cx, p.runs))),
  )
  if (words.length || boxed.length) return [paragraph(words), ...boxed]
  if (block.brokenImage) cx.out.lost.pictures++
  else if (block.previewText?.trim() && !block.chartDisplay && !block.diagramDisplay)
    return [paragraph(inline(cx, [{ text: block.previewText }]))]
  else if (!block.decorative) cx.out.lost.objects++
  return []
}

/** a run of Word list paragraphs as nested lists */
function listOf(items: { kind: 'bullet' | 'ordered'; level: number; content: JSONContent[] }[]) {
  const top: JSONContent[] = []
  const open: { level: number; list: JSONContent }[] = []
  for (const { kind, level, content } of items) {
    const type = kind === 'ordered' ? 'orderedList' : 'bulletList'
    let last = open[open.length - 1]
    while (last && (last.level > level || (last.level === level && last.list.type !== type))) {
      open.pop()
      last = open[open.length - 1]
    }
    if (!last || last.level < level) {
      const list: JSONContent = { type, content: [] }
      const parent = last?.list.content?.[last.list.content.length - 1]
      if (parent) parent.content!.push(list)
      else top.push(list)
      last = { level, list }
      open.push(last)
    }
    last.list.content!.push({ type: 'listItem', content: [paragraph(content)] })
  }
  return top
}

const textOf = (nodes: readonly JSONContent[] = []): string =>
  nodes.map((n) => n.text ?? (n.type === 'hardBreak' ? ' ' : textOf(n.content))).join('')

/**
 * The document cut into chapters. A chapter begins at each heading of the highest level that is
 * used more than once (or at the only one), and at those above it: a book title over "Heading 2"
 * chapters does not make the whole book one chapter.
 */
export async function readDocx(bytes: Uint8Array, name: string): Promise<ReadDocx> {
  const parsed = await parseDocx(bytes)
  const out: ReadDocx = {
    chapters: [],
    pictures: [],
    lost: { pictures: 0, objects: 0, comments: parsed.comments.length },
    revisions: false,
  }
  const cx: Reading = { parsed, out, notes: [] }
  // a heading style that numbers itself is read as a list item by the engine
  const headingLevels = new Map([...parsed.headingStyleIds].map(([level, id]) => [id, level]))
  const heading = (b: Block): Block => {
    const level = b.type === 'listItem' && b.styleId ? headingLevels.get(b.styleId) : undefined
    return level ? { ...b, type: 'heading', level } : b
  }
  const kept = parsed.blocks.filter((b) => {
    const gone = b.blockRevision?.kind === 'del' || b.moveRevision === 'from'
    if (gone || b.blockRevision) out.revisions = true
    return !gone
  })
  const live = kept.map(heading)
  const levels = live
    .filter((b) => b.type === 'heading' && b.runs?.some((r) => !r.del && r.text.trim()))
    .map((b) => b.level ?? 1)
  const uses = (level: number) => levels.filter((l) => l === level).length
  const cut =
    [1, 2, 3, 4, 5, 6].find((level) => uses(level) > 1) ?? (levels.length ? Math.min(...levels) : 0)

  let chapter: ReadChapter & { above?: boolean } = { title: name, content: [], above: true }
  const close = () => {
    chapter.content.push(...cx.notes.splice(0))
    // nothing before the first heading, or a title that only stands over the chapters
    if (chapter.content.length || !chapter.above)
      out.chapters.push({ title: chapter.title, content: chapter.content })
  }
  const items: Parameters<typeof listOf>[0] = []
  const endList = () => chapter.content.push(...listOf(items.splice(0)))
  for (const block of live) {
    if (block.type === 'listItem') {
      const content = inline(cx, block.runs ?? [])
      const { kind, ilvl } = block.list ?? { kind: 'bullet' as const, ilvl: 0 }
      if (content.length) items.push({ kind, level: ilvl, content })
      continue
    }
    endList()
    if (block.type === 'heading') {
      const level = Math.min(block.level ?? 1, 6)
      const content = inline(cx, block.runs ?? [], true)
      const title = textOf(content).trim()
      if (!title) {
        // a heading that holds only a picture
        if (content.length) chapter.content.push(paragraph(content))
      } else if (level <= cut) {
        const pictures = content.filter((n) => n.type === 'image')
        close()
        chapter = {
          title: title.slice(0, 200),
          content: pictures.length ? [paragraph(pictures)] : [],
          above: level < cut,
        }
      } else chapter.content.push({ type: 'heading', attrs: { level }, content })
    } else if (block.type === 'table') {
      if (block.table) chapter.content.push(...table(cx, block.table))
    } else if (block.type === 'image') {
      const lead = block.imageLeadingText?.trim()
      const wrap = (block.imageWrap && WRAPS[block.imageWrap]) || 'inline'
      const nodes = pictureNode(cx, block.imageDataUrl, block.imageWidthPx, wrap)
      if (lead) chapter.content.push(paragraph(inline(cx, [{ text: lead }])))
      if (nodes.length) chapter.content.push(paragraph(nodes))
    } else {
      const nodes =
        block.type === 'passthrough'
          ? passthrough(cx, block)
          : [paragraph(inline(cx, block.runs ?? []))]
      // Markdown has no empty paragraphs
      chapter.content.push(...nodes.filter((n) => n.type !== 'paragraph' || n.content?.length))
    }
  }
  endList()
  close()
  if (!out.chapters.length) out.chapters.push({ title: name, content: [] })
  return out
}

/** saves the pictures the chapters show, and gives each chapter's Markdown as the editor writes it */
export async function writeChapters(
  store: ProjectStore,
  read: ReadDocx,
): Promise<{ title: string; markdown: string }[]> {
  const files = new Map<string, Promise<{ file: string; width: number } | null>>()
  const save = async (dataUrl: string) => {
    try {
      const blob = dataUrlBlob(dataUrl)
      if (blob.size > MAX_PASTED_IMAGE_BYTES) return null
      const drawn = await asPng(blob)
      const kind = kindOfMime(blob.type)
      const original = kind
        ? { bytes: new Uint8Array(await blob.arrayBuffer()), kind }
        : { bytes: drawn.png, kind: 'png' as const }
      return {
        file: await savePastedPicture(store, original, drawn.png, drawn),
        width: drawn.width,
      }
    } catch (error) {
      console.warn('[wordpad2] a picture of the Word file cannot be read:', error)
      return null
    }
  }
  const place = async (node: JSONContent): Promise<JSONContent[]> => {
    if (node.type === 'image') {
      const { dataUrl, width, wrap } = read.pictures[Number(node.attrs?.src)]!
      if (!files.has(dataUrl)) files.set(dataUrl, save(dataUrl))
      const saved = await files.get(dataUrl)!
      if (!saved) {
        read.lost.pictures++
        return []
      }
      const alt = imageAlt('그림', width === saved.width ? null : width, wrap)
      return [{ type: 'image', attrs: { src: saved.file, alt } }]
    }
    if (!node.content) return [node]
    const content: JSONContent[] = []
    for (const child of node.content) content.push(...(await place(child)))
    return node.type === 'paragraph' && node.content.length && !content.length
      ? []
      : [{ ...node, content }]
  }
  const writer = new Editor({
    extensions: buildExtensions({
      slashController: {
        onOpen: () => {},
        onUpdate: () => {},
        onKeyDown: () => false,
        onClose: () => {},
      },
      slashItems: () => [],
    }),
  })
  try {
    const out: { title: string; markdown: string }[] = []
    for (const { title, content } of read.chapters) {
      const [doc] = await place({ type: 'doc', content })
      if (!doc?.content?.length) out.push({ title, markdown: '' })
      else {
        writer.commands.setContent(doc, { errorOnInvalidContent: true })
        out.push({ title, markdown: `${writer.getMarkdown().trimEnd()}\n` })
      }
    }
    return out
  } finally {
    writer.destroy()
  }
}

function dataUrlBlob(dataUrl: string): Blob {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl)
  if (!match) throw new Error('not a picture')
  return new Blob([Uint8Array.from(atob(match[2]!), (c) => c.charCodeAt(0))], { type: match[1] })
}
