// wordpad2 fork: the whole manuscript as one Word, Hangul or PDF file, with the page setup kept in
// wordpad.json (wordpad src/export/docx.ts and src/ui/PrintView.tsx). Word bytes come from the app's
// own document engine, and the PDF goes through its print path.
import katex from 'katex'
import { Editor } from '@tiptap/core'
import type { JSONContent } from '@tiptap/core'
import { DOMSerializer, type Node as PMNode } from '@tiptap/pm/model'
import {
  buildBlankDocx,
  generateTocFieldXml,
  PAGE_MARK,
  parseDocx,
  saveDocx,
  TOTAL_PAGES_MARK,
  type HfParagraph,
  type NewImage,
  type NoteInfo,
  type ParaFormat,
  type SaveBlock,
  type SaveOptions,
} from '@genoffice/docx-engine'
import {
  allScenes,
  BASE_LINE_HEIGHT,
  columnGapMm,
  compile,
  fillTemplate,
  pageNumberText,
  pageSize,
  parseImageAlt,
  printCss,
  type CompileOptions,
  type CompiledBlock,
  type Manifest,
  type NodeId,
  type PageSetup,
  type ProjectStore,
} from '@wordpad2/manuscript'
import type { ImageData } from '../../shared/ipc'
import { buildExtensions } from '../editor/extensions'
import { mapDocToSaveBlocks, type DiagramRenderer } from '../export/docxExport'
import { decodeImageDataUrl, toDocxImage } from '../export/exportImage'
import { buildPrintHtml } from '../export/printHtml'
import { withChangeTags } from './changeTags'
import { acceptedDoc } from './trackChanges'

/** a chapter file that cannot be read: nothing is exported, so that no chapter goes missing unseen */
export class MissingChapter extends Error {}

type Piece = Exclude<CompiledBlock, { kind: 'scene' }> | { kind: 'scene'; doc: PMNode }

/** the manuscript in outline order, each chapter read as the editor reads it */
export async function collectManuscript(
  store: ProjectStore,
  manifest: Manifest,
  options: CompileOptions,
): Promise<Piece[]> {
  const texts = new Map<NodeId, string>()
  for (const scene of allScenes(manifest.tree)) {
    const text = await store.read(scene.file)
    if (text === null) throw new MissingChapter(scene.title)
    texts.set(scene.id, text)
  }
  const reader = new Editor({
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
    return compile(manifest.tree, texts, options).map((block) => {
      if (block.kind !== 'scene') return block
      withChangeTags(() => reader.commands.setContent(block.markdown, { contentType: 'markdown' }))
      return { kind: 'scene', doc: acceptedDoc(reader.state) }
    })
  } finally {
    reader.destroy()
  }
}

/** pictures by the path a chapter names them with; the ones not found are listed */
export class Pictures {
  readonly missing = new Set<string>()
  constructor(
    private readonly store: ProjectStore,
    private readonly readRemote: (src: string) => Promise<ImageData | null>,
  ) {}

  async load(src: string): Promise<ImageData | null> {
    const data = decodeImageDataUrl(src) ?? (await this.read(src).catch(() => null))
    if (!data) this.missing.add(src)
    return data
  }

  private async read(src: string): Promise<ImageData | null> {
    if (/^https?:/i.test(src)) return this.readRemote(src)
    const mime = MIMES[/\.(\w+)$/.exec(src)?.[1]?.toLowerCase() ?? '']
    const bytes = mime ? await this.store.readBytes(decodeURI(src)) : null
    if (!bytes) return null
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000)
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { base64: btoa(binary), mime: mime! }
  }
}
const MIMES: Record<string, ImageData['mime']> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
}

/** where a new page begins: at parts, or at parts and chapters; never at the very start */
function withBreaks(pieces: readonly Piece[], page: PageSetup): (Piece & { newPage?: boolean })[] {
  const out: (Piece & { newPage?: boolean })[] = []
  let started = false
  let titled = false
  for (const piece of pieces) {
    // a lone * * * would be left at the end of a page
    if (piece.kind === 'separator' && page.newPageFor === 'chapter') continue
    const chapterStart = piece.kind === 'sceneTitle' || (piece.kind === 'scene' && !titled)
    const newPage =
      started &&
      ((page.newPageFor !== 'none' && piece.kind === 'heading' && piece.level === 1) ||
        (page.newPageFor === 'chapter' && chapterStart && out[out.length - 1]?.kind === 'scene'))
    out.push(newPage ? { ...piece, newPage } : piece)
    titled = piece.kind === 'sceneTitle'
    started = true
  }
  return out
}

const levelOf = (piece: Piece) =>
  piece.kind === 'heading' ? piece.level : piece.kind === 'sceneTitle' ? 4 : null

/** a mapped block with Word's own references for the note placeholders, no wider than the column */
function fitted(block: SaveBlock, width: number): SaveBlock {
  if (block.kind === 'xml') {
    // a table is made as wide as a Letter page's text: fit it to this page's column
    const made = Number(/<w:tblW w:w="(\d+)" w:type="dxa"/.exec(block.xml)?.[1] ?? width)
    const xml = block.xml
      .replace(
        /(<w:(?:tblW|gridCol|tcW) w:w=")(\d+)/g,
        (_m, tag: string, w: string) => tag + Math.round((Number(w) * width) / made),
      )
      .replace(
        /<w:r>(?:<w:rPr>(?:(?!<\/w:rPr>).)*<\/w:rPr>)?<w:t[^>]*>\ue011(\d+)<\/w:t><\/w:r>/g,
        '<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="$1"/></w:r>',
      )
    return { ...block, xml }
  }
  if (block.kind !== 'generated' || !block.block.runs) return block
  const runs = block.block.runs.map((run) => {
    const id = /^\ue011(\d+)$/.exec(run.text)?.[1]
    return id ? { text: '', noteRef: { kind: 'footnote' as const, id } } : run
  })
  return { ...block, block: { ...block.block, runs } }
}

const twips = (mm: number) => Math.round((mm * 1440) / 25.4)
const FONT = 'Malgun Gothic'

const WORD_WRAPS: Record<string, NewImage['wrap']> = {
  'square-left': 'square-left',
  'square-right': 'square-right',
  'tight-left': 'tight-left',
  'tight-right': 'tight-right',
  behind: 'behind',
  front: 'front',
}

export async function manuscriptDocx(
  title: string,
  pieces: readonly Piece[],
  page: PageSetup,
  pictures: Pictures,
  renderDiagram?: DiagramRenderer,
  /** the bytes go on to the Hangul converter */
  forHangul = false,
): Promise<Uint8Array> {
  const { w, h } = pageSize(page)
  const { margin } = page
  const textMm = w - margin.left - margin.right
  const columnMm = (textMm - columnGapMm(page) * (page.columns - 1)) / page.columns
  const maxPx = Math.max(48, Math.round((columnMm * 96) / 25.4))

  // the whole manuscript is mapped at once (lists are numbered over all of it); what is not chapter
  // text stands in it as a placeholder paragraph
  const own: (SaveBlock[] | 'break')[] = []
  const content: JSONContent[] = []
  const put = (blocks: SaveBlock[] | 'break') => {
    content.push({ type: 'paragraph', content: [{ type: 'text', text: `\ue010${own.length}` }] })
    own.push(blocks)
  }
  const paragraph = (text: string, format: ParaFormat = {}, sizeHalf?: number): SaveBlock => ({
    kind: 'generated',
    block: {
      type: 'paragraph',
      runs: [{ text, ...(sizeHalf ? { bold: true, sizeHalfPoints: sizeHalf } : {}) }],
      format,
    },
  })
  const images: { src: string; alt: string }[] = []
  // real Word footnotes, numbered over the whole manuscript: [^1] may stand in every chapter
  // shortcut: a note keeps its text only (no bold, no links), until someone needs more
  const notes: NoteInfo[] = []
  let written = new Map<string, string>() // the open chapter's [^label]: texts
  const used = new Set<string>()
  const label = (node: JSONContent) => String(node.attrs?.label ?? '')
  const numbered = (node: JSONContent): JSONContent => {
    // the Hangul converter drops a note in a table: there it stays as text
    if (forHangul && node.type === 'table') {
      const outer = written
      written = new Map()
      const content = node.content?.map(numbered)
      written = outer
      return { ...node, content }
    }
    if (node.type === 'footnoteReference' && written.has(label(node))) {
      used.add(label(node))
      const text = written.get(label(node))!
      notes.push({
        id: String(notes.length + 1),
        text,
        // the Hangul converter takes a note's first run for its number and drops it (bold: not joined to the text)
        ...(forHangul ? { richParas: [[{ text: '\u200b', bold: true }, { text }]] } : {}),
      })
      return { type: 'text', text: `\ue011${notes.length}` }
    }
    if (node.type === 'image') {
      images.push({ src: String(node.attrs?.src ?? ''), alt: String(node.attrs?.alt ?? '') })
      const alt = parseImageAlt(node.attrs?.alt as string | null).name
      return { ...node, attrs: { ...node.attrs, src: String(images.length - 1), alt } }
    }
    return node.content ? { ...node, content: node.content.map(numbered) } : node
  }

  const placed = withBreaks(pieces, page)
  if (page.titlePage) {
    put([paragraph(title, { align: 'center', spaceBefore: 3600 }, 56)])
    put('break')
  }
  const entries = placed.flatMap((p) => {
    const level = levelOf(p)
    return level ? [{ level, text: (p as { text: string }).text }] : []
  })
  if (page.toc && entries.length) {
    const lines = generateTocFieldXml(entries).map((xml): SaveBlock => ({
      kind: 'xml',
      // the generator's tab stop is a Letter page's
      xml: xml.replaceAll('w:pos="9350"', `w:pos="${twips(columnMm)}"`),
    }))
    put([paragraph('목차', { spaceAfter: 240 }, 32), ...lines])
    put('break')
  }
  for (const piece of placed) {
    if (piece.newPage) put('break')
    const level = levelOf(piece)
    if (piece.kind === 'scene') {
      written = new Map()
      used.clear()
      piece.doc.forEach((n) => {
        const name = String(n.attrs.label ?? '')
        if (n.type.name === 'footnoteDefinition' && !written.has(name))
          written.set(name, n.textBetween(0, n.content.size, ' ', ' ').trim())
      })
      const chapter = numbered(piece.doc.toJSON() as JSONContent).content ?? []
      // a note nothing points to stays in the text
      content.push(...chapter.filter((n) => n.type !== 'footnoteDefinition' || !used.has(label(n))))
    } else if (piece.kind === 'separator') put([paragraph('* * *', { align: 'center' })])
    else
      put([
        {
          kind: 'generated',
          block: { type: 'heading', level: level!, runs: [{ text: piece.text }] },
        },
      ])
  }

  const mapped = await mapDocToSaveBlocks(
    { type: 'doc', content },
    async (index) => {
      const { src, alt } = images[Number(index)]!
      const data = await pictures.load(src)
      const image = data && (await toDocxImage(data, maxPx))
      if (!image) return null
      const { width, wrap } = parseImageAlt(alt)
      const scale = width ? Math.min(width, maxPx) / image.widthPx : 1
      return {
        ...image,
        widthPx: Math.round(image.widthPx * scale),
        heightPx: Math.max(1, Math.round(image.heightPx * scale)),
        ...(WORD_WRAPS[wrap] ? { wrap: WORD_WRAPS[wrap] } : {}),
        ...(wrap === 'top-bottom' ? { align: 'center' as const } : {}),
      }
    },
    renderDiagram,
  )
  const blocks: SaveBlock[] = []
  let breakNext = false
  const push = (block: SaveBlock) => {
    if (breakNext && block.kind === 'generated')
      block = {
        ...block,
        block: { ...block.block, format: { ...block.block.format, pageBreakBefore: true } },
      }
    // a picture or a table cannot carry the break: an empty paragraph does
    else if (breakNext) blocks.push(paragraph('', { pageBreakBefore: true }))
    breakNext = false
    blocks.push(block)
  }
  for (const block of mapped.blocks) {
    const text = block.kind === 'generated' ? block.block.runs?.[0]?.text : undefined
    const mark = /^\ue010(\d+)$/.exec(text ?? '')
    const mine = mark ? own[Number(mark[1])] : undefined
    if (mine === 'break') breakNext = true
    else if (mine) mine.forEach(push)
    else push(fitted(block, twips(columnMm)))
  }

  const header = fillTemplate(page.header, title).trim()
  const footer = fillTemplate(page.footer, title).trim()
  const number = pageNumberText(page.pageNumber, PAGE_MARK, TOTAL_PAGES_MARK)
  const line = (text: string, align: 'left' | 'center'): HfParagraph => ({
    align,
    runs: [{ text }],
  })
  const footLines = [
    ...(footer ? [line(footer, 'left')] : []),
    ...(number ? [line(number, 'center')] : []),
  ]
  const options: SaveOptions = {
    ...mapped.options,
    section: {
      pageWidth: twips(w),
      pageHeight: twips(h),
      orientation: page.landscape ? 'landscape' : 'portrait',
      marginTop: twips(margin.top),
      marginBottom: twips(margin.bottom),
      marginLeft: twips(margin.left),
      marginRight: twips(margin.right),
      headerDist: twips(margin.top / 2),
      footerDist: twips(margin.bottom / 2),
      pageBorder: false,
      columns: page.columns,
      colSpace: twips(columnGapMm(page)),
    },
    styleUpserts: [
      {
        styleId: 'Normal',
        rPr: { font: FONT, eastAsiaFont: FONT, sizeHalfPoints: Math.round(page.fontPt * 2) },
        // Word's single line of this font stands for the print view's basic spacing
        pPr: { lineSpacing: page.lineHeight / BASE_LINE_HEIGHT },
      },
    ],
    ...(header ? { header: { text: header, paras: [line(header, 'center')] } } : {}),
    ...(footLines.length
      ? { footer: { text: footer, pageNumber: Boolean(number), paras: footLines } }
      : {}),
    ...(page.titlePage ? { titlePg: true } : {}),
    ...(notes.length ? { footnotes: notes } : {}),
  }
  return saveDocx(await parseDocx(await buildBlankDocx()), blocks, options)
}

const PDF_CSS = `
.print-view > h1, .print-view > h2, .print-view > h3 { border: 0; }
/* a picture the text flows around stays in its chapter */
.print-view > * { clear: both; }
.page-break { break-before: page; }
.print-cover { padding-top: 60mm; text-align: center; font-size: 28pt; font-weight: 700; break-after: page; }
.print-toc { break-after: page; }
.print-toc p { margin: 0.2em 0; }
.print-separator { text-align: center; }
img[data-wrap='with-text'] { display: inline-block; vertical-align: bottom; margin: 2px; }
img[data-wrap$='-left'] { float: left; margin: 4px 14px 8px 0; }
img[data-wrap$='-right'] { float: right; margin: 4px 0 8px 14px; }
img[data-wrap='top-bottom'] { display: block; margin: 8px auto; clear: both; }
img[data-wrap='behind'] { position: absolute; z-index: -1; opacity: 0.45; }
img[data-wrap='front'] { position: absolute; z-index: 2; }
`

/** a page for the print window; the page setup is in its CSS */
export async function manuscriptPrintHtml(
  title: string,
  pieces: readonly Piece[],
  page: PageSetup,
  pictures: Pictures,
): Promise<string> {
  const root = document.createElement('div')
  const view = root.appendChild(document.createElement('div'))
  view.className = 'print-view'
  const add = (tag: string, className: string, text = '', to: HTMLElement = view) => {
    const el = to.appendChild(document.createElement(tag))
    if (className) el.className = className
    el.textContent = text
    return el
  }
  const placed = withBreaks(pieces, page)
  if (page.titlePage) add('div', 'print-cover', title)
  const heads = placed.filter((p) => levelOf(p) !== null) as { text: string }[]
  if (page.toc && heads.length) {
    const toc = add('div', 'print-toc')
    add('h2', '', '목차', toc)
    for (const p of placed) {
      const level = levelOf(p)
      if (level)
        add('p', '', (p as { text: string }).text, toc).style.paddingLeft = `${(level - 1) * 1.2}em`
    }
  }
  for (const piece of placed) {
    const level = levelOf(piece)
    const el =
      piece.kind === 'scene'
        ? add('div', 'print-scene')
        : piece.kind === 'separator'
          ? add('p', 'print-separator', '* * *')
          : add(`h${level}`, '', piece.text)
    if (piece.kind === 'scene')
      el.append(
        DOMSerializer.fromSchema(piece.doc.type.schema).serializeFragment(piece.doc.content),
      )
    if (piece.newPage) el.classList.add('page-break')
  }
  for (const el of view.querySelectorAll<HTMLElement>('[data-latex]'))
    katex.render(el.dataset.latex!, el, {
      throwOnError: false,
      displayMode: el.dataset.type === 'block-math',
    })
  // notes at the end of their chapter, numbered over the whole manuscript
  let count = 0
  for (const scene of view.querySelectorAll('.print-scene')) {
    const defs = [...scene.querySelectorAll<HTMLElement>('.md-footnote-def')]
    const numbers = new Map<string, number>()
    for (const ref of scene.querySelectorAll<HTMLElement>('.md-footnote-ref')) {
      const name = ref.dataset.footnote ?? ''
      const def = defs.find((d) => d.dataset.footnote === name)
      if (!def) continue
      if (!numbers.has(name)) {
        numbers.set(name, ++count)
        def.querySelector('.md-footnote-def-label')!.textContent = String(count)
        scene.append(def)
      }
      ref.textContent = String(numbers.get(name))
    }
  }
  // the sources as the chapters name them: the DOM has them resolved for the open document
  const sources: string[] = []
  for (const piece of placed)
    if (piece.kind === 'scene')
      piece.doc.descendants((n) => {
        if (n.type.name === 'image') sources.push(String(n.attrs.src ?? ''))
      })
  const shown = [...view.querySelectorAll('.print-scene img')]
  await Promise.all(
    shown.map(async (img, i) => {
      const data = await pictures.load(sources[i] ?? '')
      if (data) img.setAttribute('src', `data:${data.mime};base64,${data.base64}`)
      else img.removeAttribute('src')
    }),
  )
  const css =
    printCss(page, title) +
    `.print-view { font-size: ${page.fontPt}pt; line-height: ${page.lineHeight}; font-family: '${FONT}', sans-serif; }` +
    PDF_CSS
  // no </style> may end the sheet early: a header is the writer's own text
  return buildPrintHtml(root, title).replace(
    '</head>',
    () => `<style>${css.replace(/<\//g, '<\\/')}</style></head>`,
  )
}
