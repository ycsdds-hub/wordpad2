/**
 * wordpad2 fork: a spreadsheet put in a document as a picture of itself. The workbook travels inside
 * the PNG, in a private chunk that other programs keep and do not show, so no document engine has to
 * know about it.
 */
export const SHEET_CHUNK = 'wpXs'

/** the strokes of a drawing put in a Word document as a picture */
export const INK_CHUNK = 'wpIk'

/** the largest picture with its workbook an editor takes */
export const SHEET_PICTURE_MAX_BYTES = 10 * 1024 * 1024

export const SHEET_PICTURE_CHANNELS = {
  /** a document editor opens the spreadsheet window */
  edit: 'sheet-picture:edit',
  /** the spreadsheet window hands over the laid-out sheet */
  put: 'sheet-picture:put',
  /** main asks the spreadsheet window to do that */
  ask: 'sheet-picture:ask',
} as const

export interface SheetPicture {
  png: Uint8Array
  /** the size on the page, in CSS pixels */
  width: number
  height: number
}

/** null: closed without putting it in */
export type SheetPictureResult = SheetPicture | null

export interface SheetPictureBridge {
  /** opens the spreadsheet in `png`, or a new one, and waits for the window to close */
  edit(png: Uint8Array | null): Promise<SheetPictureResult>
}

export interface SheetLayout {
  html: string
  width: number
  height: number
}

export type SheetPutResult = 'ok' | 'too-large' | 'failed'

export interface SheetWindowBridge {
  put(layout: SheetLayout): Promise<SheetPutResult>
  onAsk(callback: () => void): () => void
}

export function base64Of(bytes: Uint8Array): string {
  let text = ''
  for (let at = 0; at < bytes.length; at += 0x8000)
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  return btoa(text)
}

export const bytesOf = (base64: string): Uint8Array =>
  Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))

/** in the picture's own pixels */
export const pngWidth = (png: Uint8Array): number =>
  new DataView(png.buffer, png.byteOffset).getUint32(16)

/** the workbook a picture carries, or null */
export const workbookOf = (png: Uint8Array): Uint8Array | null => chunkOf(png, SHEET_CHUNK)

/** what a picture carries in its private chunk `type`, or null */
export function chunkOf(png: Uint8Array, type: string): Uint8Array | null {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  if (png.byteLength < 8 || view.getUint32(0) !== 0x89504e47) return null
  for (let at = 8; at + 12 <= png.byteLength;) {
    const length = view.getUint32(at)
    if (at + 12 + length > png.byteLength) return null
    if (String.fromCharCode(...png.subarray(at + 4, at + 8)) === type)
      return png.slice(at + 8, at + 8 + length)
    at += 12 + length
  }
  return null
}
