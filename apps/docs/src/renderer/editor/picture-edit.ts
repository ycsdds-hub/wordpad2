/**
 * wordpad2 fork: the one place that edits a picture of the document, however it came in (from a file,
 * the clipboard, a drawing or a sheet) and wherever it stands. The document holds pictures as two
 * node types: a block of its own (`docProtected`) and a picture in the text, also in a table cell
 * (`docInlineImage`). Menus, ribbon and drag handles all speak the attribute names of the block.
 */
import type { Editor } from '@tiptap/core'
import { patchImageParagraphXml, patchRunPictureXml, type ImageWrap } from '@genoffice/docx-engine'
import type { Node as PmNode } from '@tiptap/pm/model'
import { NodeSelection } from '@tiptap/pm/state'
import { isOdtSession } from '../odt-gate'

export interface PictureChange {
  imageWrap?: string | null
  imageWidthPx?: number
  imageHeightPx?: number
  /** from the column and the paragraph the picture hangs on */
  imageOffsetXEmu?: number | null
  imageOffsetYEmu?: number | null
  /** margin-relative place; only a block picture has one */
  imagePosH?: 'left' | 'center' | 'right' | null
  imagePosV?: 'top' | 'center' | 'bottom' | null
  imageRotDeg?: number | null
  imageFlipH?: boolean
  imageFlipV?: boolean
  imageAlign?: string | null
  /** new bytes, a data URL; the whole file shows, so an old crop goes */
  imageDataUrl?: string
}

export interface SelectedPicture {
  pos: number
  node: PmNode
  /** the picture stands in a line of text or a table cell */
  inText: boolean
  /** under the block picture's names, for both node types */
  attrs: Record<string, unknown>
}

const isBlockPicture = (node: PmNode): boolean =>
  node.type.name === 'docProtected' && node.attrs.blockType === 'image'

/** a VML picture has no drawing that could be rewritten, and an ODT file keeps its own */
const isTextPicture = (node: PmNode): boolean =>
  node.type.name === 'docInlineImage' &&
  !node.attrs.rule &&
  !isOdtSession() &&
  (!node.attrs.xml || /<wp:(?:inline|anchor)[\s>]/.test(String(node.attrs.xml)))

/** stands for the image reference in a drawing whose bytes are new */
export const NEW_BYTES = 'wordpad2-new-bytes'

const TEXT_NAMES = {
  imageDataUrl: 'dataUrl',
  imageWidthPx: 'widthPx',
  imageHeightPx: 'heightPx',
  imageWrap: 'wrap',
  imageOffsetXEmu: 'offsetXEmu',
  imageOffsetYEmu: 'offsetYEmu',
  imageRotDeg: 'rotDeg',
  imageFlipH: 'flipH',
  imageFlipV: 'flipV',
} as const

/** the picture that is selected; for a wider selection the first block picture in it */
export function selectedPicture(editor: Editor | null): SelectedPicture | null {
  if (!editor) return null
  const { selection, doc } = editor.state
  if (selection instanceof NodeSelection && isTextPicture(selection.node)) {
    const { from: pos, node, $from } = selection
    const attrs: Record<string, unknown> = {
      docxIndex: null,
      imageAlign: $from.parent.attrs.align ?? null,
    }
    for (const [name, own] of Object.entries(TEXT_NAMES)) attrs[name] = node.attrs[own]
    return { pos, node, inText: true, attrs }
  }
  let found: SelectedPicture | null = null
  doc.nodesBetween(selection.from, selection.to, (node, pos) => {
    if (!found && isBlockPicture(node)) found = { pos, node, inText: false, attrs: node.attrs }
    return !found
  })
  return found
}

/** the node's attributes after the change: every picture edit ends up here */
export function pictureAttrsWith(node: PmNode, change: PictureChange): Record<string, unknown> {
  // a picture in line with the text has no place of its own
  const next: PictureChange =
    change.imageWrap === null
      ? {
          ...change,
          imagePosH: null,
          imagePosV: null,
          imageOffsetXEmu: null,
          imageOffsetYEmu: null,
        }
      : change
  return isBlockPicture(node) ? blockAttrs(node, next) : textAttrs(node, next)
}

function blockAttrs(node: PmNode, change: PictureChange): Record<string, unknown> {
  const attrs: Record<string, unknown> = { ...node.attrs, ...change }
  const data = /^data:(image\/(?:png|jpeg|gif));base64,(.*)$/s.exec(change.imageDataUrl ?? '')
  if (!data) return attrs
  const bytes = { base64: data[2]!, mime: data[1]! }
  // the replaced file is the full picture: a crop or fill window kept from Word would clip it
  attrs.imageCrop = null
  attrs.imageFillRect = null
  // a picture the file already has swaps its bytes in place, so its drawing XML survives
  if (node.attrs.docxIndex != null) attrs.imageReplace = bytes
  else attrs.genImage = { ...bytes, widthPx: attrs.imageWidthPx, heightPx: attrs.imageHeightPx }
  return attrs
}

function textAttrs(node: PmNode, change: PictureChange): Record<string, unknown> {
  const attrs: Record<string, unknown> = { ...node.attrs }
  for (const [name, own] of Object.entries(TEXT_NAMES)) {
    const value = change[name as keyof typeof TEXT_NAMES]
    if (value !== undefined) attrs[own] = value
  }
  if (change.imageWrap === null)
    Object.assign(attrs, { relH: null, relV: null, lineCenterV: false })
  if (change.imageDataUrl !== undefined) {
    // the drawing stays, with its alt text and link; the save lands the new bytes for the mark
    attrs.xml = String(attrs.xml ?? '')
      .replace(
        /<a:blip\b[^>]*?(?:\/>|>[\s\S]*?<\/a:blip>)/,
        `<a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${NEW_BYTES}"/>`,
      )
      .replace(/<a:srcRect\b[^>]*?(?:\/>|>[\s\S]*?<\/a:srcRect>)/, '')
  }
  if (attrs.xml) attrs.xml = drawingXmlWith(String(attrs.xml), attrs, change)
  return attrs
}

/** the drawing of a picture in the text, brought to the node's attributes */
export function drawingXmlWith(
  xml: string,
  attrs: Record<string, unknown>,
  change: PictureChange = {},
): string {
  const out = patchRunPictureXml(xml, {
    widthPx: attrs.widthPx as number | null,
    heightPx: attrs.heightPx as number | null,
    wrap: attrs.wrap as ImageWrap | null,
    offsetXEmu: attrs.offsetXEmu as number | null,
    offsetYEmu: attrs.offsetYEmu as number | null,
    relH: attrs.relH as 'page' | 'margin' | null,
    relV: attrs.relV as 'page' | 'margin' | 'line' | null,
    lineCenterV: attrs.lineCenterV as boolean,
  })
  const { imageRotDeg, imageFlipH, imageFlipV } = change
  return imageRotDeg === undefined && imageFlipH === undefined && imageFlipV === undefined
    ? out
    : patchImageParagraphXml(out, {
        ...(imageRotDeg !== undefined ? { rotDeg: imageRotDeg ?? 0 } : {}),
        ...(imageFlipH !== undefined ? { flipH: imageFlipH } : {}),
        ...(imageFlipV !== undefined ? { flipV: imageFlipV } : {}),
      })
}

/** change the selected picture, or every block picture of a wider selection; false with none */
export function editPicture(editor: Editor, change: PictureChange): boolean {
  const picture = selectedPicture(editor)
  if (!picture || !editor.isEditable) return false
  const { selection, doc, tr } = editor.state
  const { pos, node, inText } = picture
  if (inText) {
    if (change.imageAlign !== undefined) {
      // Word lines a picture in the text up by its paragraph
      const { $from } = selection
      tr.setNodeMarkup($from.before(), undefined, {
        ...$from.parent.attrs,
        align: change.imageAlign,
      })
    }
    tr.setNodeMarkup(pos, undefined, pictureAttrsWith(node, change))
  } else {
    doc.nodesBetween(selection.from, selection.to, (block, at) => {
      if (isBlockPicture(block)) tr.setNodeMarkup(at, undefined, pictureAttrsWith(block, change))
    })
  }
  if (selection instanceof NodeSelection) tr.setSelection(NodeSelection.create(tr.doc, pos))
  editor.view.dispatch(tr)
  editor.view.focus()
  return true
}

/**
 * Select the picture painted at a point of the window, also one that text covers: a plain click there
 * goes to the letters.
 */
export function selectPictureAt(editor: Editor, x: number, y: number): boolean {
  for (const el of document.elementsFromPoint(x, y)) {
    const box = el.closest('.doc-img-wrap, .doc-inline-img')
    if (!box || !editor.view.dom.contains(box)) continue
    let at = -1
    editor.state.doc.descendants((node, pos) => {
      if (at >= 0) return false
      if ((isBlockPicture(node) || isTextPicture(node)) && editor.view.nodeDOM(pos)?.contains(box))
        at = pos
      return at < 0
    })
    if (at < 0) continue
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, at)))
    editor.view.focus()
    return true
  }
  return false
}
