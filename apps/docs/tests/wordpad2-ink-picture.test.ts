/** wordpad2 fork: drawings as pictures, and the one way every picture is edited */
import { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { parseDocx, saveDocx, type ParsedDocFull } from '@genoffice/docx-engine'
import { INK_CHUNK, base64Of, bytesOf, chunkOf } from '@genoffice/electron-utils/sheet-picture'
import JSZip from 'jszip'
import { afterEach, describe, expect, it } from 'vitest'
import { buildDocx, TINY_PNG_BASE64 } from '../../../packages/docx-engine/tests/helpers/build-docx'
import { blocksToPmDoc, pmDocToSavePlan, type PmNode } from '../src/renderer/editor/convert'
import { editorExtensions } from '../src/renderer/editor/extensions'
import { setFloatingWrap } from '../src/renderer/editor/floating-z-order'
import type { InkStroke } from '../src/renderer/editor/ink'
import {
  clusterOf,
  drawingFrom,
  drawingOfPicture,
  placeItem,
  putDrawing,
  type InkDrawing,
} from '../src/renderer/editor/ink-picture'
import { withNewPictures } from '../src/renderer/editor/new-cell-pictures'
import {
  editPicture,
  selectedPicture,
  type PictureChange,
} from '../src/renderer/editor/picture-edit'
import { strokesAfterHistory } from '../src/renderer/use-ink-pictures'

const stroke = (x = 0): InkStroke => ({
  tool: 'pen',
  color: 'C00000',
  width: 2,
  points: [
    { x, y: 1 },
    { x: x + 10.04, y: 5 },
  ],
})
const drawing: InkDrawing = { width: 20, height: 8, items: [{ stroke: stroke() }] }
const TINY = bytesOf(TINY_PNG_BASE64)

describe('the strokes inside the picture', () => {
  it('come back from the file, and the PNG around them is untouched', async () => {
    const png = putDrawing(TINY, drawing)
    const back = drawingFrom(chunkOf(png, INK_CHUNK))!
    expect(back).toMatchObject({ width: 20, height: 8 })
    expect(back.items[0]!.stroke!.points[1]).toEqual({ x: 10, y: 5 })
    expect(png.slice(0, TINY.length - 12)).toEqual(TINY.slice(0, -12))
    expect(png.slice(-12)).toEqual(TINY.slice(-12))
    expect(await drawingOfPicture(`data:image/png;base64,${base64Of(png)}`)).toEqual(back)
  })

  it('give two equal drawings different files', () => {
    expect(putDrawing(TINY, drawing)).not.toEqual(putDrawing(TINY, drawing))
  })

  it('are left out when they are not strokes', () => {
    const chunk = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))
    const bad = [
      { stroke: { ...stroke(), color: 'red"/>' } },
      { stroke: { ...stroke(), points: [{ x: 'a', y: 1 }] } },
      { image: { dataUrl: 'https://example.com/a.png', offsetXPx: 0, offsetYPx: 0 } },
      null,
    ]
    expect(drawingFrom(chunk({ ...drawing, v: 1, items: bad }))).toBeNull()
    expect(drawingFrom(new TextEncoder().encode('{'))).toBeNull()
    expect(drawingFrom(null)).toBeNull()
  })
})

describe('what a click picks', () => {
  it('is every stroke reached over small gaps', () => {
    const box = (x: number) => ({ x, y: 0, w: 10, h: 10 })
    const boxes = new Map([
      ['a', box(0)],
      ['b', box(20)],
      ['c', box(40)],
      ['far', box(100)],
    ])
    expect(clusterOf(boxes, 'a').sort()).toEqual(['a', 'b', 'c'])
    expect(clusterOf(boxes, 'far')).toEqual(['far'])
  })

  it('moves and scales with its line width', () => {
    const moved = placeItem({ stroke: stroke() }, 5, 5, 2, 2).stroke!
    expect(moved.points[0]).toEqual({ x: 10, y: 12 })
    expect(moved.width).toBe(4)
  })
})

describe('undo and redo of a layout change', () => {
  it('moves the strokes the other way, and only for that step', () => {
    // [to, redo, picture before, picture after]
    expect(strokesAfterHistory('picture', false, true, false)).toBe('add')
    expect(strokesAfterHistory('picture', true, false, true)).toBe('remove')
    expect(strokesAfterHistory('ink', false, false, true)).toBe('remove')
    expect(strokesAfterHistory('ink', true, true, false)).toBe('add')
    // the picture was deleted by hand: undo brings it back, redo deletes it again
    expect(strokesAfterHistory('picture', false, false, true)).toBeNull()
    expect(strokesAfterHistory('picture', true, true, false)).toBeNull()
  })
})

const editors: Editor[] = []
afterEach(() => editors.splice(0).forEach((editor) => editor.destroy()))

async function open(bytes: Uint8Array) {
  const parsed = await parseDocx(bytes)
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: editorExtensions,
    content: blocksToPmDoc(parsed.blocks) as never,
  })
  editors.push(editor)
  return { editor, parsed }
}

async function save(editor: Editor, parsed: ParsedDocFull) {
  const { doc, newPictures } = withNewPictures(editor.getJSON() as PmNode)
  return saveDocx(parsed, pmDocToSavePlan(doc, parsed.blocks).saveBlocks, { newPictures })
}

const xmlOf = async (bytes: Uint8Array) =>
  (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string')

function selectPicture(editor: Editor) {
  let at = -1
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'docInlineImage' || node.attrs.blockType === 'image') at = pos
  })
  expect(at).toBeGreaterThanOrEqual(0)
  editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, at)))
}

const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`
const TABLE =
  '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid>' +
  `<w:tr><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${p('cell')}</w:tc></w:tr></w:tbl>`
const URL = `data:image/png;base64,${TINY_PNG_BASE64}`

/** a document whose file already holds one picture, in the place asked for */
async function savedWith(place: 'cell' | 'text' | 'block') {
  const { editor, parsed } = await open(
    await buildDocx({ bodyXml: p('before') + TABLE + p('after') }),
  )
  if (place === 'block') {
    const node = editor.schema.nodes.docProtected!.create({
      blockType: 'image',
      imageDataUrl: URL,
      imageWidthPx: 40,
      imageHeightPx: 20,
      genImage: { base64: TINY_PNG_BASE64, mime: 'image/png', widthPx: 40, heightPx: 20 },
    })
    editor.view.dispatch(editor.state.tr.insert(0, node))
  } else {
    let at = -1
    const word = place === 'cell' ? 'cell' : 'after'
    editor.state.doc.descendants((node, pos) => {
      if (node.isText && node.text === word) at = pos + word.length
    })
    const attrs = { dataUrl: URL, widthPx: 40, heightPx: 20 }
    const node = editor.schema.nodes.docInlineImage!.create(attrs)
    editor.view.dispatch(editor.state.tr.insert(at, node))
  }
  return { editor, parsed, saved: await save(editor, parsed) }
}

const EDIT: PictureChange = {
  imageWrap: 'square-right',
  imageWidthPx: 80,
  imageHeightPx: 60,
  imageRotDeg: 90,
  imageFlipH: true,
}

describe.each(['cell', 'text', 'block'] as const)('a picture in a %s', (place) => {
  it('takes the same edits before it was ever saved', async () => {
    const { editor, parsed } = await savedWith(place)
    selectPicture(editor)
    expect(editPicture(editor, EDIT)).toBe(true)
    const again = await open(await save(editor, parsed))
    selectPicture(again.editor)
    expect(selectedPicture(again.editor)!.attrs).toMatchObject(EDIT)
  })

  it('takes the same edits when the file already has it', async () => {
    const { saved } = await savedWith(place)
    const { editor, parsed } = await open(saved)
    selectPicture(editor)
    expect(selectedPicture(editor)!.inText).toBe(place !== 'block')
    expect(editPicture(editor, EDIT)).toBe(true)
    const bytes = await save(editor, parsed)
    expect(await xmlOf(bytes)).toContain('<wp:wrapSquare')
    const again = await open(bytes)
    selectPicture(again.editor)
    expect(selectedPicture(again.editor)!.attrs).toMatchObject(EDIT)
  })

  it.each(['square-left', 'topBottom', 'behind', 'front', null])(
    'keeps the layout %s and comes back in line',
    async (wrap) => {
      const { saved } = await savedWith(place)
      const { editor, parsed } = await open(saved)
      selectPicture(editor)
      setFloatingWrap(editor, wrap)
      const again = await open(await save(editor, parsed))
      selectPicture(again.editor)
      expect(selectedPicture(again.editor)!.attrs.imageWrap ?? null).toBe(wrap)
      setFloatingWrap(again.editor, null)
      const xml = await xmlOf(await save(again.editor, again.parsed))
      expect(xml).toContain('<wp:inline')
      expect(xml).not.toContain('<wp:anchor')
    },
  )

  it('takes new bytes and keeps its size and layout', async () => {
    const { saved } = await savedWith(place)
    const { editor, parsed } = await open(saved)
    selectPicture(editor)
    setFloatingWrap(editor, 'topBottom')
    const url = `data:image/png;base64,${base64Of(putDrawing(TINY, drawing))}`
    editPicture(editor, { imageDataUrl: url })
    const bytes = await save(editor, parsed)
    const again = await open(bytes)
    selectPicture(again.editor)
    const { attrs } = selectedPicture(again.editor)!
    expect(attrs).toMatchObject({ imageWrap: 'topBottom', imageWidthPx: 40, imageHeightPx: 20 })
    const files = (await JSZip.loadAsync(bytes)).file(/^word\/media\//)
    const pngs = await Promise.all(files.map((file) => file.async('uint8array')))
    expect(pngs.some((png) => chunkOf(new Uint8Array(png), INK_CHUNK))).toBe(true)
  })

  it('is one undo step', async () => {
    const { saved } = await savedWith(place)
    const { editor } = await open(saved)
    selectPicture(editor)
    const before = editor.getJSON()
    editPicture(editor, { ...EDIT, imageAlign: 'center' })
    expect(selectedPicture(editor)!.attrs.imageAlign).toBe('center')
    editor.commands.undo()
    expect(editor.getJSON()).toEqual(before)
  })
})

it('new bytes keep the alt text of a picture in a cell', async () => {
  const { saved } = await savedWith('cell')
  const zip = await JSZip.loadAsync(saved)
  const xml = await zip.file('word/document.xml')!.async('string')
  zip.file('word/document.xml', xml.replace(/<wp:docPr /, '<wp:docPr descr="a cat" '))
  const { editor, parsed } = await open(await zip.generateAsync({ type: 'uint8array' }))
  selectPicture(editor)
  editPicture(editor, {
    imageDataUrl: `data:image/png;base64,${base64Of(putDrawing(TINY, drawing))}`,
  })
  const out = await xmlOf(await save(editor, parsed))
  expect(out).toContain('descr="a cat"')
  expect(out).not.toContain('new-bytes')
})

it('a wider selection changes every picture in it', async () => {
  const { editor } = await savedWith('block')
  const first = editor.state.doc.firstChild!
  editor.view.dispatch(editor.state.tr.insert(editor.state.doc.content.size, first))
  editor.commands.selectAll()
  editPicture(editor, { imageWrap: 'behind' })
  const wraps: unknown[] = []
  editor.state.doc.forEach((node) => {
    if (node.attrs.blockType === 'image') wraps.push(node.attrs.imageWrap)
  })
  expect(wraps).toEqual(['behind', 'behind'])
})
