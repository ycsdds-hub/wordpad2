/**
 * wordpad2 fork: the text layout of what was drawn. A drawing either lies over the text (live strokes
 * on the overlay, the way the Draw tab always worked) or stands in the document as a picture with one
 * of the picture layouts. This hook turns one into the other and keeps undo right on both sides.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as PmNode } from '@tiptap/pm/model'
import { NodeSelection, type Transaction } from '@tiptap/pm/state'
import { useI18n } from './i18n/locale'
import { inkText } from './ink-strings'
import { measureAnchors, pickAnchor } from './components/InkOverlay'
import { MAX_IMAGE_WIDTH_PX, type InkPenSettings } from './components/ribbon-tabs'
import { showToast } from './components/toast-bus'
import { editPicture, selectedPicture } from './editor/picture-edit'
import type { InkAnnotation, InkTool } from './editor/ink'
import {
  annotationOf,
  drawingOfPicture,
  inkBounds,
  placeItem,
  renderDrawing,
  unionBounds,
  type InkDrawing,
} from './editor/ink-picture'

/** the layout of live strokes, beside the picture layouts of WRAP_OPTIONS */
export const INK_LAYOUT = 'ink'

const EMU_PER_PX = 9525

interface Swap {
  url: string
  inks: InkAnnotation[]
  to: 'picture' | 'ink'
}

const isPicture = (node: PmNode): boolean =>
  node.type.name === 'docProtected' && node.attrs.blockType === 'image'

function hasPicture(doc: PmNode, url: string): boolean {
  let found = false
  doc.forEach((node) => {
    if (isPicture(node) && node.attrs.imageDataUrl === url) found = true
  })
  return found
}

/** what to do with the strokes of a swap when undo or redo crosses it */
export function strokesAfterHistory(
  to: Swap['to'],
  redo: boolean,
  before: boolean,
  after: boolean,
): 'add' | 'remove' | null {
  if (before === after) return null
  // undone into a picture, or redone into strokes: only the step that made the swap counts, so
  // deleting the picture by hand and taking that back leaves the strokes alone
  if (after) return redo === (to === 'picture') ? 'remove' : null
  return redo === (to === 'ink') ? 'add' : null
}

export interface InkPictures {
  /** strokes are chosen with the pick tool */
  picked: boolean
  /** strokes are chosen, or the selected picture can be turned back into them */
  canInk: boolean
  setLayout: (value: string | null) => void
  restyle: (style: Partial<InkPenSettings>) => void
}

export const NO_INK_PICTURES: InkPictures = {
  picked: false,
  canInk: false,
  setLayout: () => {},
  restyle: () => {},
}

export function useInkPictures(o: {
  editor: Editor | null
  zoom: number
  annotations: InkAnnotation[]
  picked: string[]
  setPicked: (ids: string[]) => void
  /** changes the strokes and marks the document changed */
  update: (change: (prev: InkAnnotation[]) => InkAnnotation[]) => void
  setTool: (tool: InkTool) => void
  resetHistory: (editor: Editor) => void
}): InkPictures {
  const { editor } = o
  const { lang } = useI18n()
  const live = useRef(o)
  live.current = o
  const langRef = useRef(lang)
  langRef.current = lang
  const swaps = useRef<Swap[]>([])
  const busy = useRef(false)
  const [url, setUrl] = useState('')
  const [drawing, setDrawing] = useState<InkDrawing | null>(null)

  useEffect(() => {
    if (!editor) return
    const onTransaction = ({ transaction }: { transaction: Transaction }) => {
      // a turned or cropped drawing would come back in another shape
      const at = selectedPicture(editor)?.attrs
      const turned = at?.imageRotDeg || at?.imageFlipH || at?.imageFlipV || at?.imageCrop
      setUrl(turned ? '' : String(at?.imageDataUrl ?? ''))
      const history = transaction.getMeta('history$') as { redo: boolean } | undefined
      if (!history || !transaction.docChanged) return
      for (const { url, inks, to } of swaps.current) {
        const act = strokesAfterHistory(
          to,
          history.redo,
          hasPicture(transaction.before, url),
          hasPicture(transaction.doc, url),
        )
        if (!act) continue
        const ids = new Set(inks.map((ink) => ink.id))
        live.current.update((prev) => {
          const others = prev.filter((ink) => !ids.has(ink.id))
          return act === 'add' ? [...others, ...inks] : others
        })
      }
    }
    editor.on('transaction', onTransaction)
    return () => {
      editor.off('transaction', onTransaction)
    }
  }, [editor])

  // a save reads the strokes back under new ids: undo could no longer take them away
  const before = useRef(o.annotations)
  useEffect(() => {
    const known = new Set(before.current.map((ink) => ink.id))
    before.current = o.annotations
    const replaced =
      known.size > 0 && o.annotations.length > 0 && !o.annotations.some((ink) => known.has(ink.id))
    if (
      !editor ||
      !replaced ||
      !swaps.current.some(({ inks }) => inks.some((i) => known.has(i.id)))
    )
      return
    swaps.current = []
    live.current.resetHistory(editor)
  }, [editor, o.annotations])

  useEffect(() => {
    let stale = false
    setDrawing(null)
    if (url)
      drawingOfPicture(url)
        .then((found) => {
          if (!stale) setDrawing(found)
        })
        .catch((error) => console.error('[ink-picture]', error))
    return () => {
      stale = true
    }
  }, [url])

  const toPicture = useCallback(async (wrap: string | null) => {
    const { editor, zoom, annotations, picked, update, setPicked, setTool } = live.current
    if (!editor?.isEditable) return
    const anchors = measureAnchors(editor.view.dom, zoom / 100)
    const inks = annotations.filter(
      (ink) => picked.includes(ink.id) && anchors.has(ink.anchorIndex),
    )
    if (inks.length === 0) return
    const placed = inks.map((ink) => {
      const at = anchors.get(ink.anchorIndex)!
      return placeItem(ink, at.x, at.y)
    })
    const box = unionBounds(placed.map(inkBounds))
    const drawing: InkDrawing = {
      width: box.w,
      height: box.h,
      items: placed.map((item) => placeItem(item, -box.x, -box.y)),
    }
    const { doc } = editor.state
    const base64 = await renderDrawing(drawing)
    // measured on that document: another file or edit in the meantime ends it
    if (editor.isDestroyed || !editor.isEditable || editor.state.doc !== doc) return

    // the block the drawing starts at; the picture goes before it, or after it when the drawing
    // begins in its lower half and is to stand in the text
    const over = wrap === 'front' || wrap === 'behind'
    const base = editor.view.dom.getBoundingClientRect()
    let pos = 0
    let offset = { x: box.x, y: box.y }
    editor.state.doc.forEach((node, at) => {
      const dom = editor.view.nodeDOM(at)
      if (!(dom instanceof HTMLElement)) return
      const rect = dom.getBoundingClientRect()
      const top = ((rect.top - base.top) * 100) / zoom
      if (at > 0 && top > box.y) return
      const left = ((rect.left - base.left) * 100) / zoom
      offset = { x: box.x - left + parseFloat(getComputedStyle(dom).marginLeft), y: box.y - top }
      const below = !over && box.y > top + (rect.height * 50) / zoom
      pos = below ? at + node.nodeSize : at
    })
    const scale = over ? 1 : Math.min(1, MAX_IMAGE_WIDTH_PX / box.w)
    const widthPx = Math.max(1, Math.round(box.w * scale))
    const heightPx = Math.max(1, Math.round(box.h * scale))
    const dataUrl = `data:image/png;base64,${base64}`
    const node = editor.schema.nodes.docProtected!.create({
      docxIndex: null,
      blockType: 'image',
      label: inkText(langRef.current, 'inkLabel'),
      imageDataUrl: dataUrl,
      imageWidthPx: widthPx,
      imageHeightPx: heightPx,
      imageWrap: wrap,
      ...(over
        ? {
            imageOffsetXEmu: Math.round(offset.x * EMU_PER_PX),
            imageOffsetYEmu: Math.round(offset.y * EMU_PER_PX),
          }
        : {}),
      genImage: { base64, mime: 'image/png', widthPx, heightPx },
    })
    swaps.current.push({ url: dataUrl, inks, to: 'picture' })
    const tr = closeHistory(editor.state.tr).insert(pos, node)
    editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)))
    const gone = new Set(inks.map((ink) => ink.id))
    update((prev) => prev.filter((ink) => !gone.has(ink.id)))
    setPicked([])
    setTool('select')
  }, [])

  const toInk = useCallback((drawing: InkDrawing) => {
    const { editor, zoom, update, setPicked, setTool } = live.current
    const picture = selectedPicture(editor)
    if (!editor?.isEditable || !picture) return
    const outer = editor.view.nodeDOM(picture.pos)
    const image = outer instanceof HTMLElement ? (outer.querySelector('img') ?? outer) : null
    if (!image) return
    const base = editor.view.dom.getBoundingClientRect()
    const rect = image.getBoundingClientRect()
    const x = ((rect.left - base.left) * 100) / zoom
    const y = ((rect.top - base.top) * 100) / zoom
    const sx = (rect.width * 100) / zoom / drawing.width
    const sy = (rect.height * 100) / zoom / drawing.height
    const tr = closeHistory(editor.state.tr).delete(
      picture.pos,
      picture.pos + picture.node.nodeSize,
    )
    // strokes hold on to a paragraph the file already has; without one a save would lose them
    let anchored = false
    tr.doc.forEach((node) => {
      if (node.attrs.docxIndex != null) anchored = true
    })
    if (!anchored) {
      showToast(inkText(langRef.current, 'inkNoPlace'), 'error')
      return
    }
    const url = String(picture.attrs.imageDataUrl)
    editor.view.dispatch(tr)
    const anchors = measureAnchors(editor.view.dom, zoom / 100)
    const anchor = pickAnchor(anchors, { x, y })
    const at = anchor === null ? undefined : anchors.get(anchor)
    if (anchor === null || !at) {
      editor.commands.undo()
      showToast(inkText(langRef.current, 'inkNoPlace'), 'error')
      return
    }
    const inks = drawing.items.map((item) =>
      annotationOf(placeItem(placeItem(item, 0, 0, sx, sy), x - at.x, y - at.y), anchor),
    )
    swaps.current.push({ url, inks, to: 'ink' })
    update((prev) => [...prev, ...inks])
    setTool('pick')
    setPicked(inks.map((ink) => ink.id))
  }, [])

  const setLayout = useCallback(
    (value: string | null) => {
      const { editor, picked } = live.current
      if (picked.length > 0) {
        if (value === INK_LAYOUT || busy.current) return
        busy.current = true
        toPicture(value)
          .catch((error) => {
            console.error('[ink-picture]', error)
            showToast(inkText(langRef.current, 'inkFailed'), 'error')
          })
          .finally(() => {
            busy.current = false
          })
      } else if (value !== INK_LAYOUT) {
        if (editor) editPicture(editor, { imageWrap: value })
      } else if (drawing) toInk(drawing)
    },
    [drawing, toInk, toPicture],
  )

  const restyle = useCallback((style: Partial<InkPenSettings>) => {
    const { picked, update } = live.current
    if (picked.length === 0) return
    update((prev) =>
      prev.map((ink) =>
        ink.stroke && picked.includes(ink.id)
          ? { ...ink, stroke: { ...ink.stroke, ...style } }
          : ink,
      ),
    )
  }, [])

  const hasPicked = o.picked.length > 0
  return useMemo(
    () => ({ picked: hasPicked, canInk: hasPicked || drawing !== null, setLayout, restyle }),
    [hasPicked, drawing, setLayout, restyle],
  )
}
