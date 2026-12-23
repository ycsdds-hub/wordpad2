// wordpad2 fork: a spreadsheet in the document as a picture that carries its workbook
// (packages/electron-utils/src/sheet-picture.ts). The sheet itself is edited in a window of the app;
// this file is the button, the double click, and the picture's place in the document.
import { placeOf } from './calc-table.mjs'

export const SHEET_OPEN_EVENT = 'ieum:sheet-picture-open'
export const SHEET_COMMAND = 'ext:wordpad2-sheet-picture'
const BUTTON_ID = 'ieum-sheet-picture'
/** HWPUNIT in a CSS pixel */
const UNITS = 75
/** a picture taller than this could not stand on a page */
const MAX_HEIGHT = 60000

const parse = (json) => (typeof json === 'string' ? JSON.parse(json) : json)
const pathOf = ({ cellPath }) => JSON.stringify(cellPath ?? [])

/** Whether a PNG has the chunk with a workbook. */
export function carriesSheet(png) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  if (png.byteLength < 8 || view.getUint32(0) !== 0x89504e47) return false
  for (let at = 8; at + 12 <= png.byteLength; at += 12 + view.getUint32(at))
    if (view.getUint32(at + 4) === 0x77705873) return true // wpXs
  return false
}

const imageOf = (doc, picture) =>
  doc.getControlImageData(picture.sec, picture.para, pathOf(picture), picture.control)

/** `picture` with its image when it is a sheet's; null for any other */
export function readSheetPicture(doc, picture) {
  try {
    const bytes = imageOf(doc, picture)
    return bytes && carriesSheet(bytes) ? bytes : null
  } catch {
    // a picture linked or missing
    return null
  }
}

const same = (a, b) => a.length === b.length && a.every((byte, index) => byte === b[index])

const widthPx = (png) => new DataView(png.buffer, png.byteOffset).getUint32(16)
const heightPx = (png) => new DataView(png.buffer, png.byteOffset).getUint32(20)

/** the size as wide as the text and as tall as a page at most, in its proportions */
function fitted(width, height, textWidth) {
  const by = Math.min(1, textWidth / width, MAX_HEIGHT / height)
  return { width: Math.round(width * by), height: Math.round(height * by) }
}

/**
 * Puts the picture in at `at`, or in the place of `picture`, whose own scale on the page it keeps.
 * `width` and `height` are CSS pixels, `textWidth` HWPUNIT.
 */
export function writeSheetPicture(doc, request) {
  const { at, picture, source, bytes, width, height, textWidth } = request
  const ok = (json, what) => {
    const done = parse(json)
    if (!done?.ok) throw new Error(`could not ${what}: ${done?.error ?? ''}`)
    return done
  }
  if (picture) {
    const { sec, para, control } = picture
    const path = pathOf(picture)
    const now = imageOf(doc, picture)
    if (!same(now, source)) throw new Error('the picture changed behind the window')
    const inCell = picture.cellPath?.length > 0
    const props = parse(
      inCell
        ? doc.getCellPicturePropertiesByPath(sec, para, path, control)
        : doc.getPictureProperties(sec, para, control),
    )
    const size = fitted(
      (props.width * widthPx(bytes)) / widthPx(now),
      (props.height * heightPx(bytes)) / heightPx(now),
      Math.max(textWidth, props.width),
    )
    ok(
      doc.assignPictureImage(sec, para, path, control, bytes, width, height, 'png'),
      'replace the picture',
    )
    ok(
      inCell
        ? doc.setCellPicturePropertiesByPath(sec, para, path, control, JSON.stringify(size))
        : doc.setPictureProperties(sec, para, control, JSON.stringify(size)),
      'size the picture',
    )
    return { ok: true }
  }
  let { para, offset } = at
  if (at.after) {
    // behind the table or box the caret is in, on a line of its own
    doc.splitParagraph(at.sec, para, doc.getParagraphLength(at.sec, para))
    para += 1
    offset = 0
  }
  const made = ok(
    doc.insertPictureEx(
      JSON.stringify({
        sectionIdx: at.sec,
        paraIdx: para,
        charOffset: offset,
        ...fitted(width * UNITS, height * UNITS, textWidth),
        naturalWidthPx: width,
        naturalHeightPx: height,
        extension: 'png',
      }),
      bytes,
    ),
    'insert the picture',
  )
  // a new picture floats at the paper's corner
  ok(
    doc.setPictureProperties(
      at.sec,
      made.paraIdx,
      made.controlIdx,
      JSON.stringify({ treatAsChar: true }),
    ),
    'put the picture in the text',
  )
  return { ok: true }
}

let stop = null

/**
 * The command (the Table menu, the button after 계산표) and the double click. Each fires
 * SHEET_OPEN_EVENT with `{ at, picture, bytes }`; `picture` and `bytes` are null for a new sheet.
 */
export function installSheetPicture(host, label) {
  const { automation } = host
  const selected = (cursor) => {
    const ref = cursor.isInPictureObjectSelection?.() ? cursor.getSelectedPictureRef?.() : null
    if (ref?.type !== 'image' || ref.headerFooter) return null
    const picture = { sec: ref.sec, para: ref.ppi, control: ref.ci, cellPath: ref.cellPath ?? [] }
    const bytes = host.read((doc) => readSheetPicture(doc, picture))
    return bytes && { at: null, picture, bytes }
  }
  const fire = (detail) => globalThis.dispatchEvent(new CustomEvent(SHEET_OPEN_EVENT, { detail }))
  stop?.()
  for (const id of [SHEET_COMMAND, `${SHEET_COMMAND}-click`])
    try {
      automation.unregisterCommand?.(id)
    } catch {
      // the first time
    }
  const canExecute = (ctx) => ctx.hasDocument && !ctx.isFormMode
  automation.registerCommand({
    id: SHEET_COMMAND,
    label,
    canExecute,
    execute: (services) => {
      const { cursor } = services.getInputHandler()
      const place = selected(cursor) ?? placeOf(cursor)
      if (place) fire(place.bytes ? place : { at: place.at, picture: null, bytes: null })
    },
  })
  automation.registerCommand({
    id: `${SHEET_COMMAND}-click`,
    label,
    canExecute,
    execute: (services, params) => {
      const sheet = selected(services.getInputHandler().cursor)
      if (!sheet) return
      params.event.preventDefault()
      params.event.stopPropagation()
      fire(sheet)
    },
  })
  automation.addMenuItem({ menuId: 'table', commandId: SHEET_COMMAND, position: 'top' })

  const page = globalThis.document
  // before the studio's own double click, which opens the picture's settings
  const onDoubleClick = (event) => {
    if (event.target.closest?.('#scroll-container'))
      automation.execute(`${SHEET_COMMAND}-click`, { event })
  }
  page.addEventListener('dblclick', onDoubleClick, true)
  const button = page.createElement('button')
  button.id = BUTTON_ID
  button.className = 'tb-btn'
  button.title = label
  const icon = page.createElement('span')
  icon.className = 'tb-sprite icon-table'
  const text = page.createElement('span')
  text.className = 'tb-label'
  text.textContent = label
  button.append(icon, text)
  // the caret stays in the page
  button.addEventListener('mousedown', (event) => event.preventDefault())
  button.addEventListener('click', () => automation.execute(SHEET_COMMAND))
  const before = page.querySelector('#ieum-calc-table')
  ;(before ?? page.querySelector('.tb-btn[data-cmd="table:create"]'))?.after(button)
  stop = () => {
    page.removeEventListener('dblclick', onDoubleClick, true)
    button.remove()
  }
  return { ok: true }
}
