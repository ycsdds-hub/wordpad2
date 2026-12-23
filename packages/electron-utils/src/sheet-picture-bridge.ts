/** wordpad2 fork: the preload side of a spreadsheet put in a document as a picture */
import { ipcRenderer } from 'electron'
import {
  SHEET_PICTURE_CHANNELS,
  type SheetPictureBridge,
  type SheetWindowBridge,
} from './sheet-picture'

export const sheetPictureBridge = (): SheetPictureBridge => ({
  edit: (png) => ipcRenderer.invoke(SHEET_PICTURE_CHANNELS.edit, png),
})

export const sheetWindowBridge = (): SheetWindowBridge => ({
  put: (layout) => ipcRenderer.invoke(SHEET_PICTURE_CHANNELS.put, layout),
  onAsk: (callback) => {
    const listener = (): void => callback()
    ipcRenderer.on(SHEET_PICTURE_CHANNELS.ask, listener)
    return () => ipcRenderer.removeListener(SHEET_PICTURE_CHANNELS.ask, listener)
  },
})
