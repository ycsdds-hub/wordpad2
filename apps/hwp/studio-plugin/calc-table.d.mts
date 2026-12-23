import type { HwpDocument } from '@rhwp/core'

export interface CalcTableRef {
  sec: number
  para: number
  control: number
}
export interface CalcPlace {
  sec: number
  para: number
  offset: number
  /** behind the table or the text box of that paragraph */
  after: boolean
}
export interface CalcReadCell {
  text: string
  formula?: string
  format?: string
  shown?: string
  calc?: string
}
export interface CalcWriteCell {
  text: string
  formula?: string
  format?: string
  calc?: string
  /** the cell is already so */
  same?: boolean
}
export interface CalcSave {
  table: CalcTableRef | null
  at: CalcPlace
  rows: CalcWriteCell[][]
  /** the cells as read, in JSON */
  source: string
}
export interface CalcOpen {
  table: CalcTableRef | null
  at: CalcPlace
  rows: CalcReadCell[][] | null
  clicked: boolean
}
export declare const CALC_OPEN_EVENT: 'ieum:calc-open'
export declare const CALC_COMMAND: string
export declare const CALC_FIELD: string
export declare function isCalcField(field: { name?: string } | null | undefined): boolean
export declare function readCalcTable(
  doc: HwpDocument,
  table: CalcTableRef,
): CalcReadCell[][] | null
export declare function writeCalcTable(
  doc: HwpDocument,
  request: {
    table: CalcTableRef | null
    at: CalcPlace | null
    rows: CalcWriteCell[][]
    changed: (row: number, col: number) => boolean
  },
): CalcTableRef
export declare function installCalcTable(host: unknown, label: string): { ok: boolean }
