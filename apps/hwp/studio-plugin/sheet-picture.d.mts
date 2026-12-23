import type { CalcPlace } from './calc-table.mjs'

export interface SheetPictureRef {
  sec: number
  para: number
  control: number
  cellPath: unknown[]
}
/** `picture` and `bytes` are null for a new sheet, `at` for one that is there */
export interface SheetPictureOpen {
  at: CalcPlace | null
  picture: SheetPictureRef | null
  bytes: Uint8Array | null
}
interface SheetPicturePlace {
  at: CalcPlace | null
  picture: SheetPictureRef | null
  /** the picture's bytes as read */
  source: Uint8Array | null
  /** CSS pixels */
  width: number
  height: number
}
export interface SheetPictureSave extends SheetPicturePlace {
  base64: string
}
export declare const SHEET_OPEN_EVENT: 'ieum:sheet-picture-open'
export declare const SHEET_COMMAND: string
export declare function carriesSheet(png: Uint8Array): boolean
export declare function readSheetPicture(doc: unknown, picture: SheetPictureRef): Uint8Array | null
export declare function writeSheetPicture(
  doc: unknown,
  request: SheetPicturePlace & { bytes: Uint8Array; textWidth: number },
): { ok: true }
export declare function installSheetPicture(host: unknown, label: string): { ok: boolean }
