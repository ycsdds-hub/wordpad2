// wordpad2 fork: joins the spreadsheet window to the Word editor. The sheet stands in the document as
// a picture that carries its workbook (packages/electron-utils/src/sheet-picture.ts).
import { useEffect } from 'react'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { closeHistory } from '@tiptap/pm/history'
import type { Editor } from '@tiptap/core'
import type { Node as PmNode } from '@tiptap/pm/model'
import {
  base64Of,
  bytesOf,
  pngWidth,
  workbookOf,
  type SheetPicture,
  type SheetPictureBridge,
} from '@genoffice/electron-utils/sheet-picture'
import { SHEET_OPEN_EVENT } from '@genoffice/ui/calc'
import { calcText } from '@genoffice/ui/calc-strings'
import { insertImageFromDataUrl, MAX_IMAGE_WIDTH_PX } from '../components/ribbon-tabs'
import { showToast } from '../components/toast-bus'
import { useI18n } from '../i18n/locale'
import { isOdtSession } from '../odt-gate'

interface Target {
  pos: number
  node: PmNode
  png: Uint8Array
}

const isPicture = (node: PmNode | null | undefined): node is PmNode =>
  node?.type.name === 'docProtected' && node.attrs.blockType === 'image'

/** the picture's file when it carries a sheet; null for any other */
async function sheetOf(node: PmNode): Promise<Uint8Array | null> {
  const url = String(node.attrs.imageDataUrl ?? '')
  const data = /^data:image\/png;base64,(.+)$/s.exec(url)
  if (!data) return window.desktop.sheetPicture(url)
  const png = bytesOf(data[1]!)
  return workbookOf(png) ? png : null
}

/** in the place of the old picture, whose own scale on the page it keeps */
export function replaceSheetPicture(editor: Editor, target: Target, sheet: SheetPicture): void {
  const { pos, node, png } = target
  const now = Number(node.attrs.imageWidthPx) || sheet.width
  const wanted = (now * pngWidth(sheet.png)) / pngWidth(png)
  const width = Math.max(1, Math.round(Math.min(wanted, Math.max(now, MAX_IMAGE_WIDTH_PX))))
  const height = Math.max(1, Math.round((width * sheet.height) / sheet.width))
  const base64 = base64Of(sheet.png)
  const bytes = { base64, mime: 'image/png' }
  const saved = node.attrs.docxIndex !== null && node.attrs.docxIndex !== undefined
  editor.view.dispatch(
    editor.state.tr.setNodeMarkup(pos, undefined, {
      ...node.attrs,
      imageDataUrl: `data:image/png;base64,${base64}`,
      imageWidthPx: width,
      imageHeightPx: height,
      imageCrop: null,
      imageFillRect: null,
      ...(saved
        ? { imageReplace: bytes }
        : { genImage: { ...bytes, widthPx: width, heightPx: height } }),
    }),
  )
}

export async function insertSheetPicture(
  editor: Editor,
  sheet: SheetPicture,
  label: string,
): Promise<boolean> {
  // a table cell or a picture selected takes no picture of its own: it goes below
  const { selection, doc, schema } = editor.state
  const { $from } = selection
  const inBody = selection instanceof TextSelection && $from.depth === 1
  if (!inBody) {
    const at = $from.depth > 0 ? $from.after(1) : selection.to
    const tr = editor.state.tr.insert(
      Math.min(at, doc.content.size),
      schema.nodes.docParagraph!.create(),
    )
    editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 1)))
  }
  return insertImageFromDataUrl(
    editor,
    `data:image/png;base64,${base64Of(sheet.png)}`,
    label,
    sheet,
  )
}

export function WordSheetPicture({ editor }: { editor: Editor | null }) {
  const { lang } = useI18n()
  useEffect(() => {
    const sheets = (window as unknown as { wordpad2SheetPicture?: SheetPictureBridge })
      .wordpad2SheetPicture
    if (!editor || !sheets) return
    const allowed = () => editor.isEditable && !isOdtSession()
    let busy = false
    const run = async (found: { pos: number; node: PmNode } | null, always: boolean) => {
      if (busy || !allowed()) return
      busy = true
      try {
        const png = found && (await sheetOf(found.node))
        if (!png && !always) return
        const sheet = await sheets.edit(png)
        if (!sheet || editor.isDestroyed) return
        editor.view.dispatch(closeHistory(editor.state.tr))
        // the document can change behind the window (AI, a reload): never write over something else
        if (png && found && editor.state.doc.nodeAt(found.pos)?.eq(found.node))
          replaceSheetPicture(editor, { ...found, png }, sheet)
        else {
          if (!(await insertSheetPicture(editor, sheet, calcText(lang, 'insertSheet'))))
            throw new Error('the editor refused the picture')
          showToast(calcText(lang, 'sheetCarried'))
        }
      } catch (error) {
        console.error('[sheet-picture]', error)
        showToast(calcText(lang, 'sheetFailed'), 'error')
      } finally {
        busy = false
        if (!editor.isDestroyed) editor.commands.focus()
      }
    }
    const onOpen = () => {
      const { selection } = editor.state
      const node = selection instanceof NodeSelection ? selection.node : null
      void run(isPicture(node) ? { pos: selection.from, node } : null, true)
    }
    const onDoubleClick = (e: MouseEvent) => {
      const img = (e.target as Element | null)?.closest?.('.doc-protected')
      if (!img || !editor.view.dom.contains(img)) return
      const pos = editor.view.posAtDOM(img, 0)
      const at = [pos, pos - 1].find((p) => p >= 0 && isPicture(editor.state.doc.nodeAt(p)))
      if (at !== undefined) void run({ pos: at, node: editor.state.doc.nodeAt(at)! }, false)
    }
    window.addEventListener(SHEET_OPEN_EVENT, onOpen)
    window.addEventListener('dblclick', onDoubleClick)
    return () => {
      window.removeEventListener(SHEET_OPEN_EVENT, onOpen)
      window.removeEventListener('dblclick', onDoubleClick)
    }
  }, [editor, lang])
  return null
}
