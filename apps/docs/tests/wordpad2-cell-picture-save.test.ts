/** wordpad2 fork: a picture put into a table cell is still there after saving and reopening */
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { CellSelection } from '@tiptap/pm/tables'
import {
  NEW_PICTURE_TOKEN_PREFIX,
  parseDocx,
  saveDocx,
  type ParsedDocFull,
} from '@genoffice/docx-engine'
import { docxToOdt, odtToDocx, saveOdt } from '@genoffice/odt-engine'
import JSZip from 'jszip'
import { afterEach, describe, expect, it } from 'vitest'
import { buildDocx, TINY_PNG_BASE64 } from '../../../packages/docx-engine/tests/helpers/build-docx'
import { insertImageFromDataUrl } from '../src/renderer/components/ribbon-tabs'
import { blocksToPmDoc, pmDocToSavePlan, type PmNode } from '../src/renderer/editor/convert'
import { editorExtensions } from '../src/renderer/editor/extensions'
import { withNewPictures } from '../src/renderer/editor/new-cell-pictures'

const PNG = `data:image/png;base64,${TINY_PNG_BASE64}`
const cell = (inner: string) =>
  `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${inner}</w:tc>`
const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`
const TABLE =
  '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>' +
  '<w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid>' +
  `<w:tr>${cell(p('left'))}${cell(p('right'))}</w:tr></w:tbl>`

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

const openTable = async () => open(await buildDocx({ bodyXml: p('before') + TABLE + p('after') }))

/** what buildDocBytes does with the body */
async function save(editor: Editor, parsed: ParsedDocFull) {
  const { doc, newPictures } = withNewPictures(editor.getJSON() as PmNode)
  const plan = pmDocToSavePlan(doc, parsed.blocks)
  return saveDocx(parsed, plan.saveBlocks, { newPictures })
}

function caretAfter(editor: Editor, text: string) {
  let at = -1
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text) at = pos + text.length
  })
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, at)))
}

const addPicture = (editor: Editor, dataUrl = PNG) =>
  insertImageFromDataUrl(editor, dataUrl, 'pic', { width: 40, height: 20 })

const shape = (editor: Editor) => editor.state.doc.toString()
const ONE_PICTURE =
  'docTable(docTableRow(docTableCell(docParagraph("left", docInlineImage)), docTableCell(docParagraph("right"))))'

describe('a picture in a table cell', () => {
  it('goes into the cell and leaves the table whole', async () => {
    const { editor } = await openTable()
    caretAfter(editor, 'left')
    expect(await addPicture(editor)).toBe(true)
    expect(shape(editor)).toContain(ONE_PICTURE)
  })

  it('is there after saving and reopening, with its size and bytes', async () => {
    const { editor, parsed } = await openTable()
    caretAfter(editor, 'left')
    await addPicture(editor)
    const bytes = await save(editor, parsed)
    const xml = await (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string')
    expect(xml).not.toContain(NEW_PICTURE_TOKEN_PREFIX)

    const again = await open(bytes)
    expect(shape(again.editor)).toContain(ONE_PICTURE)
    let picture: Record<string, unknown> = {}
    again.editor.state.doc.descendants((node) => {
      if (node.type.name === 'docInlineImage') picture = node.attrs
    })
    expect(picture).toMatchObject({ dataUrl: PNG, widthPx: 40, heightPx: 20 })
    // nothing changed since: the table keeps its bytes
    const plan = pmDocToSavePlan(again.editor.getJSON() as PmNode, again.parsed.blocks)
    expect(plan.changedCount).toBe(0)
  })

  it('is saved beside a picture the cell already had', async () => {
    const first = await openTable()
    caretAfter(first.editor, 'left')
    await addPicture(first.editor)
    const second = await open(await save(first.editor, first.parsed))
    let after = -1
    second.editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'docInlineImage') after = pos + 1
    })
    second.editor.commands.setTextSelection(after)
    await addPicture(second.editor)
    const third = await open(await save(second.editor, second.parsed))
    expect(shape(third.editor)).toContain('docParagraph("left", docInlineImage, docInlineImage)')
  })

  it('gives every picture its own drawing id, a copy too', async () => {
    const { editor, parsed } = await openTable()
    caretAfter(editor, 'left')
    await addPicture(editor)
    caretAfter(editor, 'right')
    await addPicture(editor, PNG.replace('image/png', 'image/jpeg'))
    const zip = await JSZip.loadAsync(await save(editor, parsed))
    const xml = await zip.file('word/document.xml')!.async('string')
    const ids = [...xml.matchAll(/<wp:docPr id="(\d+)"/g)].map((m) => m[1])
    expect(new Set(ids).size).toBe(2)
    expect(ids).toHaveLength(2)
    const media = Object.keys(zip.files).filter((f) => /^word\/media\/./.test(f))
    expect(media.map((f) => f.split('.').pop()).sort()).toEqual(['jpg', 'png'])
  })

  it('is saved in an ODT document as well', async () => {
    const source = await buildDocx({ bodyXml: p('before') + TABLE + p('after') })
    const originalOdt = (await docxToOdt(source)).odtBytes
    const { docxBytes, bridge } = await odtToDocx(originalOdt)
    const { editor, parsed } = await open(docxBytes)
    caretAfter(editor, 'left')
    await addPicture(editor)
    const saved = await saveOdt({ originalOdt, bridge, editedDocx: await save(editor, parsed) })
    const zip = await JSZip.loadAsync(saved)
    const xml = await zip.file('content.xml')!.async('string')
    const first = /<table:table-cell\b.*?<\/table:table-cell>/s.exec(xml)![0]
    const href = /left.*<draw:image\b[^>]*xlink:href="([^"]+)"/s.exec(first)?.[1]
    expect(await zip.file(href!)!.async('base64')).toBe(TINY_PNG_BASE64)
  })

  it('does not replace the text of several selected cells', async () => {
    const { editor } = await openTable()
    const cells: number[] = []
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'docTableCell') cells.push(pos)
    })
    editor.view.dispatch(
      editor.state.tr.setSelection(
        CellSelection.create(editor.state.doc, cells[0]!, cells[1]!) as never,
      ),
    )
    await addPicture(editor)
    // the cell the selection ended in takes it
    expect(shape(editor)).toContain(
      'docTable(docTableRow(docTableCell(docParagraph("left")), docTableCell(docParagraph("right", docInlineImage))))',
    )
  })

  it('still puts a picture of its own block into the body', async () => {
    const { editor } = await openTable()
    caretAfter(editor, 'after')
    await addPicture(editor)
    expect(shape(editor)).toMatch(/docParagraph\("after"\), docProtected, docParagraph\)$/)
  })

  it('leaves a document without new pictures as the same object', async () => {
    const { editor } = await openTable()
    const json = editor.getJSON() as PmNode
    expect(withNewPictures(json)).toEqual({ doc: json })
    expect(withNewPictures(json).doc).toBe(json)
  })
})
