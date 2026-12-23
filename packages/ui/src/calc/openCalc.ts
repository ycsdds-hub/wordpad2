// wordpad2 fork: the ribbon and the slash menu ask the editor's own part for the window with this event
export const CALC_OPEN_EVENT = 'wordpad2:calc-open'
export const openCalc = (): void => void window.dispatchEvent(new Event(CALC_OPEN_EVENT))

/** the same for the spreadsheet window, whose sheet stands in the document as a picture */
export const SHEET_OPEN_EVENT = 'wordpad2:sheet-open'
export const openSheet = (): void => void window.dispatchEvent(new Event(SHEET_OPEN_EVENT))
