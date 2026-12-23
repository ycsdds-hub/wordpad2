// wordpad2 fork: joins the spreadsheet window to the whiteboard. The sheet stands on the board as an
// image object whose PNG carries its workbook (packages/electron-utils/src/sheet-picture.ts).
import { useEffect } from 'react'
import type { BoardObject, ImageProps } from '@genoffice/whiteboard-engine'
import {
  bytesOf,
  workbookOf,
  type SheetPictureBridge,
} from '@genoffice/electron-utils/sheet-picture'
import { SHEET_OPEN_EVENT } from '@genoffice/ui/calc'
import { calcText } from '@genoffice/ui/calc-strings'
import type { WhiteboardSession } from '../document/session'
import { useI18n } from '../i18n/locale'

/** opens the sheet of the image `id`, or an empty one for a new image */
export const openSheetPicture = (id: string | null): void => {
  window.dispatchEvent(new CustomEvent(SHEET_OPEN_EVENT, { detail: id }))
}

/** the picture's file when the object is an image that carries a sheet */
export function readBoardSheet(
  session: Pick<WhiteboardSession, 'getResourceDataUrl'>,
  object: BoardObject | undefined,
): Uint8Array | null {
  if (object?.kind !== 'image') return null
  const url = session.getResourceDataUrl((object.props as unknown as ImageProps).resourceId)
  const data = /^data:image\/png;base64,(.+)$/s.exec(url ?? '')
  const png = data && bytesOf(data[1]!)
  return png && workbookOf(png) ? png : null
}

interface Props {
  session: WhiteboardSession
  onNotice: (text: string) => void
}

export function WhiteboardSheetPicture({ session, onNotice }: Props) {
  const { lang } = useI18n()
  useEffect(() => {
    const sheets = (window as unknown as { wordpad2SheetPicture?: SheetPictureBridge })
      .wordpad2SheetPicture
    if (!sheets) return
    let busy = false
    const run = async (id: string | null) => {
      if (busy) return
      busy = true
      const find = () => session.getDocument().objects.find((o) => o.id === id)
      try {
        const old = readBoardSheet(session, find())
        const sheet = await sheets.edit(old)
        if (!sheet) return
        // the board can change behind the window (AI): never write over something else
        const now = old && readBoardSheet(session, find())
        const same = !!now && now.length === old.length && now.every((byte, i) => byte === old[i])
        if (!session.putSheetPicture(same ? id : null, sheet, calcText(lang, 'insertSheet')))
          throw new Error('the board refused the picture')
        if (!same) onNotice(calcText(lang, 'sheetCarried'))
      } catch (error) {
        console.error('[sheet-picture]', error)
        onNotice(calcText(lang, 'sheetFailed'))
      } finally {
        busy = false
      }
    }
    const open = (e: Event) => void run((e as CustomEvent<string | null>).detail)
    window.addEventListener(SHEET_OPEN_EVENT, open)
    return () => window.removeEventListener(SHEET_OPEN_EVENT, open)
  }, [session, onNotice, lang])
  return null
}
