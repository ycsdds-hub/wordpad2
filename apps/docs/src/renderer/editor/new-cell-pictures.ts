/** wordpad2 fork: pictures put into a table cell have no drawing XML yet, and the save drops such a picture */
import {
  inlinePictureDrawingXml,
  NEW_PICTURE_TOKEN_PREFIX,
  type NewImage,
} from '@genoffice/docx-engine'
import type { PmNode } from './convert'
import { drawingXmlWith, NEW_BYTES } from './picture-edit'

export type NewPictures = Record<string, { base64: string; mime: NewImage['mime'] }>

/**
 * The document with drawing XML on every new inline picture, and the bytes
 * saveDocx lands for them. Tokens are given out here, at save time, so a copied
 * picture never shares one with its original.
 */
export function withNewPictures(doc: PmNode): { doc: PmNode; newPictures?: NewPictures } {
  const newPictures: NewPictures = {}
  let count = 0
  const visit = (node: PmNode): PmNode => {
    const old = String(node.attrs?.xml ?? '')
    if (node.type === 'docInlineImage' && (!old || old.includes(NEW_BYTES)) && !node.attrs?.rule) {
      const data = /^data:(image\/(?:png|jpeg|gif));base64,(.+)$/s.exec(
        String(node.attrs?.dataUrl ?? ''),
      )
      const widthPx = Number(node.attrs?.widthPx)
      const heightPx = Number(node.attrs?.heightPx)
      if (!data || !(widthPx > 0) || !(heightPx > 0)) return node
      const token = `${NEW_PICTURE_TOKEN_PREFIX}${++count}`
      newPictures[token] = { base64: data[2]!, mime: data[1] as NewImage['mime'] }
      if (old) return { ...node, attrs: { ...node.attrs, xml: old.replace(NEW_BYTES, token) } }
      const { rotDeg, flipH, flipV } = node.attrs!
      const plain = inlinePictureDrawingXml({
        rId: token,
        docPrId: token,
        widthPx,
        heightPx,
        ...(rotDeg ? { rotDeg: Number(rotDeg) } : {}),
        ...(flipH ? { flipH: true } : {}),
        ...(flipV ? { flipV: true } : {}),
      })
      const xml = drawingXmlWith(plain, node.attrs!)
      return { ...node, attrs: { ...node.attrs, xml } }
    }
    if (!node.content) return node
    const content = node.content.map(visit)
    return content.some((child, i) => child !== node.content![i]) ? { ...node, content } : node
  }
  const out = visit(doc)
  return count > 0 ? { doc: out, newPictures } : { doc: out }
}
