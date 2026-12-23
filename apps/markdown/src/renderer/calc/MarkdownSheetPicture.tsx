// wordpad2 fork: joins the spreadsheet window to the Markdown editor. The sheet stands in the text as
// an ordinary PNG file that carries its workbook (packages/electron-utils/src/sheet-picture.ts):
// beside the document in assets/, or in the manuscript's own assets/ while a chapter is open.
import { useEffect } from 'react'
import { NodeSelection } from '@tiptap/pm/state'
import { closeHistory } from '@tiptap/pm/history'
import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { changeImageAlt, imageAlt, parseImageAlt } from '@wordpad2/manuscript'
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
import type { ManuscriptBridge } from '../../shared/manuscript-ipc'
import { showToast } from '../components/toast-bus'
import { setSheetPictureOpener } from '../editor/localImage'
import { useI18n } from '../i18n/locale'
import { saveSheetFile } from '../manuscript/drawings'
import { storeFromBridge } from '../manuscript/session'

type Found = { pos: number; node: PMNode }

/** a chapter's picture keeps its width in the name (`name|width`), any other in the width attribute */
export function newSheetAttrs(src: string, name: string, width: number, chapter: boolean) {
  return chapter
    ? { src, alt: imageAlt(name, width) }
    : { src, alt: name, width: Math.round(width) }
}

/** the changed picture's file, at the scale the old one stood at; one without a set width has none */
export function changedSheetAttrs(attrs: PMNode['attrs'], src: string, grown: number) {
  const named = parseImageAlt(attrs.alt as string | null).width
  const width = Number(attrs.width) || null
  return {
    ...attrs,
    src,
    ...(named ? { alt: changeImageAlt(attrs.alt as string, { width: named * grown }) } : {}),
    ...(width ? { width: Math.round(width * grown) } : {}),
    height: null,
  }
}

interface Props {
  editor: Editor | null
  /** null for a document not saved yet, which has no folder for a picture */
  filePath: string | null
  /** set while a manuscript chapter is open */
  chapter: ManuscriptBridge | undefined
}

export function MarkdownSheetPicture({ editor, filePath, chapter }: Props) {
  const { t, lang } = useI18n()
  useEffect(() => {
    const sheets = (window as unknown as { wordpad2SheetPicture?: SheetPictureBridge })
      .wordpad2SheetPicture
    if (!editor || !sheets) return
    const store = chapter && storeFromBridge(chapter, 'paint')
    let busy = false

    const read = async (node: PMNode): Promise<Uint8Array | null> => {
      const src = String(node.attrs.src ?? '')
      // a sheet always sits in a file of the document; nothing is fetched to find out
      if (!/\.png$/i.test(src) || /^https?:/i.test(src)) return null
      const file = store ? null : await window.markdownApi.readImage(src)
      const png = store ? await store.readBytes(src) : file && bytesOf(file.base64)
      return png && workbookOf(png) ? png : null
    }
    const write = async (sheet: SheetPicture): Promise<string> => {
      const width = pngWidth(sheet.png)
      const size = { width, height: Math.round((width * sheet.height) / sheet.width) }
      const src = store
        ? await saveSheetFile(store, sheet.png, size)
        : await window.markdownApi.saveImage({ base64: base64Of(sheet.png), ext: 'png' })
      if (!src) throw new Error('the picture file was not written')
      return src
    }
    const run = async (found: Found | null, png: Uint8Array | null) => {
      if (busy || !editor.isEditable) return
      if (!store && !filePath) return showToast(t('imageNeedsSavedDocument'), 'error')
      busy = true
      try {
        const sheet = await sheets.edit(png)
        if (!sheet || editor.isDestroyed) return
        const src = await write(sheet)
        if (editor.isDestroyed) return
        editor.view.dispatch(closeHistory(editor.state.tr))
        // the text can change behind the window (AI, a reload): never write over something else
        if (png && found && editor.state.doc.nodeAt(found.pos)?.eq(found.node)) {
          const attrs = changedSheetAttrs(
            found.node.attrs,
            src,
            pngWidth(sheet.png) / pngWidth(png),
          )
          editor.view.dispatch(
            editor.state.tr.setNodeMarkup(found.pos, undefined, attrs, found.node.marks),
          )
          return
        }
        const name = calcText(lang, 'insertSheet')
        const image = { type: 'image', attrs: newSheetAttrs(src, name, sheet.width, !!store) }
        // a line of its own, except in a table, whose cells hold one line
        const inTable = editor.isActive('table')
        const content = inTable ? image : { type: 'paragraph', content: [image] }
        if (!editor.chain().focus().insertContent(content).run())
          throw new Error('the editor refused the picture')
        showToast(calcText(lang, 'sheetCarried'))
      } catch (error) {
        console.error('[sheet-picture]', error)
        showToast(calcText(lang, 'sheetFailed'), 'error')
      } finally {
        busy = false
        if (!editor.isDestroyed) editor.commands.focus()
      }
    }
    const onOpen = async () => {
      const { selection } = editor.state
      const node = selection instanceof NodeSelection ? selection.node : null
      const found = node?.type.name === 'image' ? { pos: selection.from, node } : null
      await run(found, found && (await read(found.node).catch(() => null)))
    }
    const open = () => void onOpen()
    window.addEventListener(SHEET_OPEN_EVENT, open)
    setSheetPictureOpener((pos, node, view) => {
      if (!editor.isEditable) return view()
      void read(node)
        .catch(() => null)
        .then((png) => (png ? run({ pos, node }, png) : view()))
    })
    return () => {
      window.removeEventListener(SHEET_OPEN_EVENT, open)
      setSheetPictureOpener(null)
    }
  }, [editor, filePath, chapter, lang, t])
  return null
}
