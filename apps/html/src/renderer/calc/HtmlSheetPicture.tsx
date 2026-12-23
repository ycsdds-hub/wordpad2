// wordpad2 fork: joins the spreadsheet window to the HTML editor. The sheet stands in the page as an
// ordinary <img> whose PNG carries its workbook (packages/electron-utils/src/sheet-picture.ts).
import { useEffect, useRef, useState } from 'react'
import {
  base64Of,
  bytesOf,
  pngWidth,
  workbookOf,
  type SheetPictureBridge,
} from '@genoffice/electron-utils/sheet-picture'
import { SHEET_OPEN_EVENT } from '@genoffice/ui/calc'
import { calcText } from '@genoffice/ui/calc-strings'
import { insertOp } from '../document/insert-presets'
import type { HtmlOp } from '../document/ops'
import type { ParseMap } from '../document/parse-map'
import { useI18n } from '../i18n/locale'

interface Props {
  getText: () => string
  getMap: () => ParseMap
  /** writes what the panels still hold into the source */
  flush: () => void
  selectedSid: () => number | null
  canEdit: () => boolean
  /** a page not saved yet has no folder for a picture */
  saved: () => boolean
  load: (src: string) => Promise<string | null>
  run: (ops: HtmlOp[], follow: 'reselect' | 'inserted') => boolean
  onNotice: (text: string) => void
}

/** the <img> as the source writes it, or null for any other element */
export function sourceImage(text: string, map: ParseMap, sid: number): HTMLImageElement | null {
  const entry = map.bySid.get(sid)
  if (entry?.tag !== 'img') return null
  const tag = text.slice(entry.startTag[0], entry.startTag[1])
  return new DOMParser().parseFromString(tag, 'text/html').querySelector('img')
}

/** the new file at the scale the old one stood at; the height follows the picture */
export function changedSheetOps(
  img: HTMLImageElement,
  sid: number,
  src: string,
  grown: number,
): HtmlOp[] {
  const ops: HtmlOp[] = [{ op: 'set_attr', sid, name: 'src', value: src }]
  const set = (name: string, value: string | null) => {
    if (img.getAttribute(name) !== value) ops.push({ op: 'set_attr', sid, name, value })
  }
  const width = Number(img.getAttribute('width'))
  if (width) set('width', String(Math.round(width * grown)))
  set('height', null)
  if (img.hasAttribute('style')) {
    const { style } = img
    if (/^[\d.]+px$/.test(style.width))
      style.width = `${Math.round(parseFloat(style.width) * grown)}px`
    if (style.height) style.removeProperty('height')
    const now = img.getAttribute('style')
    ops.push({ op: 'set_attr', sid, name: 'style', value: now || null })
  }
  return ops
}

export function HtmlSheetPicture(props: Props) {
  const { t, lang } = useI18n()
  const latest = useRef(props)
  latest.current = props
  // the status bar cuts a long line off, and this one says what travels along unseen
  const [carried, setCarried] = useState<string | null>(null)
  useEffect(() => {
    if (!carried) return
    const timer = window.setTimeout(() => setCarried(null), Math.max(4000, carried.length * 70))
    return () => window.clearTimeout(timer)
  }, [carried])
  useEffect(() => {
    const sheets = (window as unknown as { wordpad2SheetPicture?: SheetPictureBridge })
      .wordpad2SheetPicture
    if (!sheets) return
    let busy = false
    const sheetOf = async (sid: number) => {
      const { getText, getMap, load } = latest.current
      const img = sourceImage(getText(), getMap(), sid)
      const src = img?.getAttribute('src')
      // a sheet sits in the page or beside it; nothing is fetched to find out
      if (!src || /^https?:/i.test(src)) return null
      const data = /^data:image\/png;base64,(.+)$/s.exec((await load(src).catch(() => null)) ?? '')
      const png = data && bytesOf(data[1]!)
      return png && workbookOf(png) ? { src, png } : null
    }
    // the ribbon asks for the selected element; a double click in the page names its picture
    const run = async (clicked: number | undefined) => {
      const { canEdit, flush, selectedSid, saved } = latest.current
      if (busy || !canEdit()) return
      busy = true
      try {
        flush()
        const sid = clicked ?? selectedSid()
        const old = sid === null ? null : await sheetOf(sid)
        if (clicked !== undefined && !old) return
        if (!saved()) return latest.current.onNotice(t('imageNeedsSave'))
        const sheet = await sheets.edit(old?.png ?? null)
        if (!sheet) return
        const src = await window.htmlApi.saveImage({ base64: base64Of(sheet.png), ext: 'png' })
        if (!src) throw new Error('the picture file was not written')
        const { getText, getMap, run: apply, onNotice } = latest.current
        // the page can change behind the window (AI, a reload): never write over something else
        const now = old && sourceImage(getText(), getMap(), sid!)
        if (now && now.getAttribute('src') === old.src) {
          const grown = pngWidth(sheet.png) / pngWidth(old.png)
          apply(changedSheetOps(now, sid!, src, grown), 'reselect')
          return
        }
        const img = document.createElement('img')
        img.setAttribute('src', src)
        img.setAttribute('alt', calcText(lang, 'insertSheet'))
        img.setAttribute('style', `width: ${Math.round(sheet.width)}px; max-width: 100%;`)
        const map = getMap()
        const at = selectedSid()
        const op = insertOp(map, at === null ? undefined : map.bySid.get(at), img.outerHTML)
        if (!op) return onNotice(t('insertNoBody'))
        if (apply([op], 'inserted')) setCarried(calcText(lang, 'sheetCarried'))
      } catch (error) {
        console.error('[sheet-picture]', error)
        latest.current.onNotice(calcText(lang, 'sheetFailed'))
      } finally {
        busy = false
      }
    }
    const open = (e: Event) => void run((e as CustomEvent<number | undefined>).detail ?? undefined)
    window.addEventListener(SHEET_OPEN_EVENT, open)
    return () => window.removeEventListener(SHEET_OPEN_EVENT, open)
  }, [lang, t])
  return carried ? (
    <div className="sheet-carried" role="status">
      {carried}
    </div>
  ) : null
}
