// wordpad2 fork: joins the spreadsheet window to the Hangul editor. The sheet stands in the document
// as a picture that carries its workbook; the plugin (sheet-picture.mjs) reads and places it.
import { useEffect, useRef } from 'react'
import type { SheetPictureBridge } from '@genoffice/electron-utils/sheet-picture'
import type { Lang } from '@genoffice/i18n'
import { calcText } from '@genoffice/ui/calc-strings'
import {
  SHEET_OPEN_EVENT,
  type SheetPictureOpen,
  type SheetPictureSave,
} from '../../../studio-plugin/sheet-picture.mjs'

interface Props {
  /** the editor's window once a document is open */
  frame: Window | null
  bridge: {
    installSheetPicture: (label: string) => Promise<unknown>
    saveSheetPicture: (request: SheetPictureSave) => Promise<{ ok: boolean }>
  }
  lang: Lang
  onNotice: (tone: 'info' | 'error', text: string) => void
}

function base64Of(bytes: Uint8Array): string {
  let text = ''
  for (let at = 0; at < bytes.length; at += 0x8000)
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(text)
}

export function HwpSheetPicture({ frame, bridge, lang, onNotice }: Props) {
  const notice = useRef(onNotice)
  notice.current = onNotice
  useEffect(() => {
    if (!frame) return
    const sheets = (window as unknown as { wordpad2SheetPicture?: SheetPictureBridge })
      .wordpad2SheetPicture
    if (!sheets) return
    void bridge.installSheetPicture(calcText(lang, 'insertSheet')).catch(() => {})
    const edit = async ({ at, picture, bytes }: SheetPictureOpen) => {
      try {
        const source = bytes && new Uint8Array(bytes)
        const sheet = await sheets.edit(source)
        if (!sheet) return
        const done = await bridge.saveSheetPicture({
          at,
          picture,
          source,
          base64: base64Of(sheet.png),
          width: sheet.width,
          height: sheet.height,
        })
        if (!done.ok) throw new Error('the editor refused the picture')
        if (!picture) notice.current('info', calcText(lang, 'sheetCarried'))
      } catch (error) {
        console.error('[sheet-picture]', error)
        notice.current('error', calcText(lang, 'sheetFailed'))
      } finally {
        frame.focus()
      }
    }
    const open = (event: Event) => void edit((event as CustomEvent<SheetPictureOpen>).detail)
    frame.addEventListener(SHEET_OPEN_EVENT, open)
    return () => frame.removeEventListener(SHEET_OPEN_EVENT, open)
  }, [frame, bridge, lang])
  return null
}
