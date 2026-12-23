// wordpad2 fork: joins the spreadsheet window to the slides editor. The sheet stands on the slide as
// a picture that carries its workbook (packages/electron-utils/src/sheet-picture.ts).
import { useEffect, type RefObject } from 'react'
import type { RenderNode, RenderSlide } from '@genoffice/pptx-render'
import {
  base64Of,
  pngWidth,
  type SheetPicture,
  type SheetPictureBridge,
} from '@genoffice/electron-utils/sheet-picture'
import { SHEET_OPEN_EVENT } from '@genoffice/ui/calc'
import { calcText } from '@genoffice/ui/calc-strings'
import type { ActionCtx } from '../action-context'
import { FIT_WIDTH } from '../app-constants'
import { showToast } from '../components/toast-bus'
import { batched } from '../history-batch'
import { useI18n } from '../i18n/locale'

type Size = { width: number; height: number }

/** a new sheet stands in the middle, in its own size or as large as the slide allows */
export function newSheetBox(slide: Pick<RenderSlide, 'widthPx' | 'heightPx' | 'scale'>, s: Size) {
  const by = Math.min(
    slide.scale,
    (slide.widthPx * 0.9) / s.width,
    (slide.heightPx * 0.9) / s.height,
  )
  const [w, h] = [s.width * by, s.height * by]
  return { x: (slide.widthPx - w) / 2, y: (slide.heightPx - h) / 2, w, h }
}

/** the changed sheet keeps the corner and the scale of the old one, inside the slide's size */
export function changedSheetBox(
  slide: Pick<RenderSlide, 'widthPx' | 'heightPx'>,
  box: Pick<RenderNode['box'], 'x' | 'y' | 'w' | 'h'>,
  sheet: Size,
  grown: number,
) {
  const w = box.w * grown
  const h = (w * sheet.height) / sheet.width
  const by = Math.min(1, Math.max(slide.widthPx, box.w) / w, Math.max(slide.heightPx, box.h) / h)
  return { x: box.x, y: box.y, w: w * by, h: h * by }
}

export function SlidesSheetPicture({ ctxRef }: { ctxRef: RefObject<ActionCtx> }) {
  const { lang } = useI18n()
  useEffect(() => {
    const sheets = (window as unknown as { wordpad2SheetPicture?: SheetPictureBridge })
      .wordpad2SheetPicture
    if (!sheets) return
    const api = window.slidesApi
    let busy = false

    const insert = async (slideIndex: number, sheet: SheetPicture) => {
      const ctx = ctxRef.current
      if (!ctx.slide) throw new Error('no slide')
      const box = newSheetBox(ctx.slide, sheet)
      const done = await api.addImageBytes({
        slideIndex,
        base64: base64Of(sheet.png),
        ext: 'png',
        fitWidthPx: FIT_WIDTH,
        name: calcText(lang, 'insertSheet'),
        xPx: box.x,
        yPx: box.y,
        wPx: box.w,
        hPx: box.h,
      })
      if (!done || 'error' in done) throw new Error('the slide refused the picture')
      ctx.applySlide(slideIndex, done.slide)
      ctx.setSelectedIds([done.sourceId])
      ctx.setDirty(true)
      showToast(calcText(lang, 'sheetCarried'))
    }

    const replace = async (
      slideIndex: number,
      node: RenderNode,
      old: Uint8Array,
      sheet: SheetPicture,
    ) => {
      const ctx = ctxRef.current
      const box = changedSheetBox(ctx.slide!, node.box, sheet, pngWidth(sheet.png) / pngWidth(old))
      const sourceId = node.sourceId
      // the picture and its size are one step to undo
      await batched(async () => {
        const swapped = await api.replacePictureBytes({
          slideIndex,
          sourceId,
          base64: base64Of(sheet.png),
          ext: 'png',
        })
        if (!swapped || 'error' in swapped) throw new Error('the slide refused the picture')
        const sized = await api.editTransform({
          slideIndex,
          sourceId,
          xPx: box.x,
          yPx: box.y,
          wPx: box.w,
          hPx: box.h,
          rotationDeg: node.box.rotationDeg,
          fitWidthPx: FIT_WIDTH,
        })
        ctx.applySlide(slideIndex, sized ?? swapped)
      })
      ctx.setSelectedIds([sourceId])
      ctx.setDirty(true)
    }

    const run = async (always: boolean) => {
      const { slide, current, selectedIds } = ctxRef.current
      if (busy || !slide) return
      busy = true
      try {
        // shortcut: a picture inside a group is not opened, ungroup it first
        const node =
          selectedIds.length === 1
            ? slide.nodes.find((n) => n.sourceId === selectedIds[0] && n.type === 'picture')
            : undefined
        const old = node ? await api.readSheetPicture(current, node.sourceId) : null
        if (!old && !always) return
        const sheet = await sheets.edit(old)
        if (!sheet) return
        // the slide can change behind the window (AI): never write over something else
        const now = node && old ? await api.readSheetPicture(current, node.sourceId) : null
        if (now && now.length === old!.length && now.every((byte, i) => byte === old![i]))
          await replace(current, node!, old!, sheet)
        else await insert(current, sheet)
      } catch (error) {
        console.error('[sheet-picture]', error)
        showToast(calcText(lang, 'sheetFailed'), 'error')
      } finally {
        busy = false
      }
    }
    const onOpen = () => void run(true)
    const onDoubleClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.('.stage-zoom-box')) void run(false)
    }
    window.addEventListener(SHEET_OPEN_EVENT, onOpen)
    window.addEventListener('dblclick', onDoubleClick)
    return () => {
      window.removeEventListener(SHEET_OPEN_EVENT, onOpen)
      window.removeEventListener('dblclick', onDoubleClick)
    }
  }, [ctxRef, lang])
  return null
}
