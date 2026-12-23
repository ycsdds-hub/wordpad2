/**
 * wordpad2 fork: the spreadsheet window of the document editors. It is the sheets editor itself on a
 * workbook in a temporary folder; "Put in document" gives the document a PNG of the active sheet that
 * carries the workbook (electron-utils/sheet-picture).
 */
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'
import {
  BrowserWindow,
  dialog,
  screen,
  type IpcMain,
  type WebContents,
  type WebContentsView,
} from 'electron'
import {
  SHEET_CHUNK,
  SHEET_PICTURE_CHANNELS,
  SHEET_PICTURE_MAX_BYTES,
  workbookOf,
  type SheetLayout,
  type SheetPictureResult,
  type SheetPutResult,
} from '@genoffice/electron-utils/sheet-picture'
import type { Lang } from '@genoffice/i18n'
import { calcText } from '@genoffice/ui/calc-strings'
import { blankXlsxBuffer } from '@genoffice/xlsx-gateway/gateway/csv-import'
import { sheetPng } from '../../../sheets/src/main/pdf-export'
import {
  createSheetsView,
  discardSheetsRecovery,
  hasQueuedWorkbookForView,
  nudgeQueuedWorkbook,
  queueWorkbookForView,
  saveSheetsView,
  setActiveSheetsWebContents,
  setSheetsOpenCopyDirHook,
  sheetsPendingEditCount,
} from '../../../sheets/src/main/sheets-main'

/** CSS pixels: a longer side could not be drawn at its own size */
const MAX_SIDE = 8000

interface Deps {
  hostWindow: (wc: WebContents) => BrowserWindow | null
  lang: () => Lang
  title: () => string
  installMenu: () => void
}

interface OpenSheet {
  win: BrowserWindow
  view: WebContentsView
  dir: string
  /** where the workbook is now: Save As and Open move it */
  path: string
  putting: boolean
  close: (result: SheetPictureResult) => void
}

/** by the spreadsheet view's webContents id */
const sheets = new Map<number, OpenSheet>()

export const sheetPictureWindowFor = (wcId: number): BrowserWindow | undefined =>
  sheets.get(wcId)?.win

/** true: the workbook is a document's, so it is no recent file and has no tab */
export function sheetPictureOpened(wcId: number, path: string): boolean {
  const sheet = sheets.get(wcId)
  if (sheet) sheet.path = path
  return sheet !== undefined
}

/** `png` with the workbook in a chunk of its own before the end of the file */
export function putWorkbook(png: Uint8Array, workbook: Uint8Array): Uint8Array {
  const body = Buffer.concat([Buffer.from(SHEET_CHUNK, 'latin1'), workbook])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(workbook.length)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  // IEND, always the last chunk, is 12 bytes
  return Buffer.concat([png.subarray(0, -12), length, body, crc, png.subarray(-12)])
}

const digestOf = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

export function registerSheetPictureIpc(ipcMain: IpcMain, deps: Deps): void {
  setSheetsOpenCopyDirHook((wc) => sheets.get(wc.id)?.dir)

  ipcMain.handle(
    SHEET_PICTURE_CHANNELS.edit,
    async (event, png: unknown): Promise<SheetPictureResult> => {
      const parent = deps.hostWindow(event.sender)
      const now = [...sheets.values()].find(({ win }) => win.getParentWindow() === parent)
      if (now) {
        now.win.focus()
        return null
      }
      const carried = png instanceof Uint8Array ? workbookOf(png) : null
      if (png !== null && !carried) throw new Error('the picture carries no workbook')
      return openSheet(event.sender, parent, carried ?? (await blankXlsxBuffer()), deps)
    },
  )

  ipcMain.handle(
    SHEET_PICTURE_CHANNELS.put,
    async (event, layout: SheetLayout): Promise<SheetPutResult> => {
      const sheet = sheets.get(event.sender.id)
      const { html, width, height } = layout ?? {}
      if (!sheet || sheet.putting || typeof html !== 'string') return 'failed'
      if (!(width > 0 && height > 0)) return 'failed'
      if (Math.max(width, height) > MAX_SIDE) return 'too-large'
      sheet.putting = true
      try {
        if (!(await saveSheetsView(event.sender))) return 'failed'
        const workbook = await readFile(sheet.path)
        const picture = putWorkbook(await sheetPng({ html, width, height }), workbook)
        if (picture.length > SHEET_PICTURE_MAX_BYTES) return 'too-large'
        sheet.close({ png: picture, width, height })
        return 'ok'
      } catch (error) {
        console.error('[sheet-picture] could not make the picture:', error)
        return 'failed'
      } finally {
        sheet.putting = false
      }
    },
  )
}

async function openSheet(
  owner: WebContents,
  parent: BrowserWindow | null,
  workbook: Uint8Array,
  deps: Deps,
): Promise<SheetPictureResult> {
  const dir = await mkdtemp(join(tmpdir(), 'wordpad2-sheet-'))
  const path = join(dir, `${deps.title()}.xlsx`)
  await writeFile(path, workbook)
  const before = digestOf(workbook)

  const view = createSheetsView({
    includeAiHandlers: false,
    openingWorkbook: true,
    sheetPicture: true,
  })
  const wc = view.webContents
  const wcId = wc.id
  const { workAreaSize } = parent
    ? screen.getDisplayMatching(parent.getBounds())
    : screen.getPrimaryDisplay()
  const win = new BrowserWindow({
    width: Math.min(1440, workAreaSize.width),
    height: Math.min(900, workAreaSize.height),
    minWidth: 720,
    minHeight: 550,
    title: deps.title(),
    autoHideMenuBar: true,
    // the place in the document must not move while the sheet is open
    ...(parent ? { parent, modal: true } : {}),
  })
  win.contentView.addChildView(view)
  const layout = (): void => {
    const { width, height } = win.getContentBounds()
    if (width > 0 && height > 0) view.setBounds({ x: 0, y: 0, width, height })
  }
  win.on('resize', layout)
  layout()
  win.on('page-title-updated', (event) => event.preventDefault())
  win.on('focus', () => {
    setActiveSheetsWebContents(wc)
    deps.installMenu()
  })

  const result = await new Promise<SheetPictureResult>((resolve) => {
    let closed = false
    const close = (put: SheetPictureResult): void => {
      if (closed) return
      closed = true
      sheets.delete(wcId)
      owner.off('destroyed', drop)
      if (!wc.isDestroyed()) {
        discardSheetsRecovery(wc)
        wc.close()
      }
      if (!win.isDestroyed()) win.destroy()
      if (parent && !parent.isDestroyed()) parent.focus()
      resolve(put)
    }
    const drop = (): void => close(null)
    owner.once('destroyed', drop)
    win.on('closed', drop)
    wc.once('destroyed', drop)
    const sheet: OpenSheet = { win, view, dir, path, putting: false, close }
    sheets.set(wcId, sheet)

    let asking = false
    win.on('close', (event) => {
      if (closed) return
      event.preventDefault()
      if (asking || sheet.putting) return
      asking = true
      void (async () => {
        const changed =
          sheetsPendingEditCount(wcId) > 0 ||
          sheet.path !== path ||
          (await readFile(path).then(digestOf, () => '')) !== before
        if (!changed) return drop()
        const text = (key: Parameters<typeof calcText>[1]): string => calcText(deps.lang(), key)
        const { response } = await dialog.showMessageBox(win, {
          type: 'question',
          message: text('sheetChanged'),
          buttons: [text('calcDone'), text('sheetDrop'), text('sheetCancel')],
          defaultId: 0,
          cancelId: 2,
          noLink: true,
        })
        if (response === 0) wc.send(SHEET_PICTURE_CHANNELS.ask)
        if (response === 1) drop()
      })()
        .catch((error) => {
          console.error('[sheet-picture] could not ask:', error)
        })
        .finally(() => {
          asking = false
        })
    })

    queueWorkbookForView(wc, path)
    // the renderer listens for the push only once its grid is up
    const timer = setInterval(() => {
      if (closed || !hasQueuedWorkbookForView(wc)) clearInterval(timer)
      else nudgeQueuedWorkbook(wc)
    }, 500)
    wc.focus()
  })
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch((error) => {
    console.warn('[sheet-picture] could not remove the temporary workbook:', error)
  })
  return result
}
