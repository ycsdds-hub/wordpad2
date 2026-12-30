/** wordpad2 fork: the text of a shape in a table cell is still there after an edited save */
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { addRowAfter, addRowBefore, deleteRow } from '@tiptap/pm/tables'
import { parseDocx, saveDocx } from '@genoffice/docx-engine'
import JSZip from 'jszip'
import { afterEach, describe, expect, it } from 'vitest'
import { buildDocx } from '../../../packages/docx-engine/tests/helpers/build-docx'
import { blocksToPmDoc, pmDocToSavePlan, type PmNode } from '../src/renderer/editor/convert'
import { editorExtensions } from '../src/renderer/editor/extensions'
import { deleteCells, splitTableAtSelection } from '../src/renderer/editor/table-ops'

const p = (text: string) => `<w:p>${text ? `<w:r><w:t>${text}</w:t></w:r>` : ''}</w:p>`
const cell = (inner: string) =>
  `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${inner}</w:tc>`
const row = (...cells: string[]) => `<w:tr>${cells.map(cell).join('')}</w:tr>`
const table = (...rows: string[]) =>
  '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>' +
  `<w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid>${rows.join('')}</w:tbl>`

const box = `<w:txbxContent>${p('SHAPETEXT')}</w:txbxContent>`
const DRAWING =
  '<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="1000000" cy="400000"/>' +
  '<wp:docPr id="7" name="S"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
  '<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">' +
  '<wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:cNvSpPr/>' +
  '<wps:spPr><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom></wps:spPr>' +
  `<wps:txbx>${box}</wps:txbx><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing>`
/** what Word writes: the shape, and the same shape again for old programs */
const SHAPE =
  '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">' +
  `<mc:Choice Requires="wps">${DRAWING}</mc:Choice><mc:Fallback><w:pict>` +
  '<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" style="width:80pt;height:30pt">' +
  `<v:textbox>${box}</v:textbox></v:roundrect></w:pict></mc:Fallback></mc:AlternateContent>`
const withShape = (text: string, shape = SHAPE) =>
  `<w:p><w:r><w:t>${text}</w:t></w:r><w:r>${shape}</w:r></w:p>`

const editors: Editor[] = []
afterEach(() => editors.splice(0).forEach((editor) => editor.destroy()))

async function open(bodyXml: string) {
  const parsed = await parseDocx(await buildDocx({ bodyXml }))
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: editorExtensions,
    content: blocksToPmDoc(parsed.blocks) as never,
  })
  editors.push(editor)
  const save = async () => {
    const plan = pmDocToSavePlan(editor.getJSON() as PmNode, parsed.blocks)
    const bytes = await saveDocx(parsed, plan.saveBlocks)
    await parseDocx(bytes)
    const xml = await (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string')
    expect(
      new DOMParser().parseFromString(xml, 'application/xml').querySelector('parsererror'),
    ).toBe(null)
    return xml
  }
  return { editor, save }
}

/** the position in the nth empty paragraph of a cell, or before the given text */
function at(editor: Editor, text: string) {
  let found = -1
  editor.state.doc.descendants((node, pos, parent) => {
    if (found >= 0) return
    if (text ? node.isText && node.text === text : isEmptyCellPara(node, parent))
      found = text ? pos : pos + 1
  })
  expect(found).toBeGreaterThan(0)
  return found
}
const isEmptyCellPara = (
  node: { type: { name: string }; content: { size: number } },
  parent: { type: { name: string } } | null,
) =>
  node.type.name === 'docParagraph' &&
  node.content.size === 0 &&
  parent?.type.name === 'docTableCell'

const type = (editor: Editor, before: string, text = 'TYPED') =>
  editor.view.dispatch(editor.state.tr.insertText(text, at(editor, before)))
const caret = (editor: Editor, text: string) =>
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.create(editor.state.doc, at(editor, text))),
  )
const bold = (editor: Editor, text: string) => {
  const from = at(editor, text)
  editor
    .chain()
    .setTextSelection({ from, to: from + text.length })
    .toggleMark('bold')
    .run()
}
const count = (xml: string, needle: string) => xml.split(needle).length - 1
/** the cell of the saved file that holds the shape */
const shapeCell = (xml: string) =>
  xml.split('<w:tc>').find((part) => part.includes('mc:AlternateContent'))

const TABLE = table(row(withShape('beside'), p('')), row(p('below'), p('last')))
const NESTED = table(row(table(row(withShape('deep'), p('inner'))) + p(''), p('side')))

describe('a shape in a table cell', () => {
  it('stays when text goes into an empty cell, and only that cell changes', async () => {
    const { editor, save } = await open(TABLE)
    type(editor, '')
    const xml = await save()
    expect(count(xml, 'SHAPETEXT')).toBe(2)
    expect(xml).toContain(withShape('beside'))
    expect(xml).toContain('TYPED')
  })

  it('stays when other text is made bold', async () => {
    const { editor, save } = await open(TABLE)
    bold(editor, 'below')
    const xml = await save()
    expect(count(xml, 'SHAPETEXT')).toBe(2)
    expect(shapeCell(xml)).toContain('beside')
    expect(xml).toContain('<w:b/>')
  })

  it('stays when the text beside it is made bold', async () => {
    const { editor, save } = await open(TABLE)
    bold(editor, 'beside')
    expect(count(await save(), 'SHAPETEXT')).toBe(2)
  })

  it.each([
    ['after', addRowAfter],
    ['before', addRowBefore],
  ])('stays in its own cell when a row is added %s', async (_, addRow) => {
    const { editor, save } = await open(TABLE)
    caret(editor, 'beside')
    addRow(editor.state, editor.view.dispatch)
    const xml = await save()
    expect(count(xml, '<w:tr>')).toBe(3)
    expect(count(xml, 'SHAPETEXT')).toBe(2)
    expect(shapeCell(xml)).toContain('beside')
  })

  it('goes away with its row', async () => {
    const { editor, save } = await open(TABLE)
    caret(editor, 'beside')
    deleteRow(editor.state, editor.view.dispatch)
    expect(count(await save(), 'SHAPETEXT')).toBe(0)
  })

  it('stays when an empty cell beside it is deleted, and goes away with its own cell', async () => {
    const kept = await open(table(row(p(''), withShape('beside'))))
    caret(kept.editor, '')
    deleteCells('shiftLeft')(kept.editor.state, kept.editor.view.dispatch)
    const xml = await kept.save()
    expect(count(xml, 'SHAPETEXT')).toBe(2)
    expect(xml).toContain('<w:gridAfter w:val="1"/>')

    const gone = await open(TABLE)
    caret(gone.editor, 'beside')
    deleteCells('shiftLeft')(gone.editor.state, gone.editor.view.dispatch)
    expect(count(await gone.save(), 'SHAPETEXT')).toBe(0)
  })

  it('stays in the second half of a table split in two', async () => {
    const { editor, save } = await open(
      table(row(p('top'), p('x')), row(withShape('beside'), p('y'))),
    )
    caret(editor, 'beside')
    splitTableAtSelection()(editor.state, editor.view.dispatch)
    const xml = await save()
    expect(count(xml, '<w:tbl>')).toBe(2)
    expect(count(xml, 'SHAPETEXT')).toBe(2)
  })

  it('stays without the copy for old programs', async () => {
    const { editor, save } = await open(table(row(withShape('beside', DRAWING), p('x'))))
    type(editor, 'beside')
    expect(count(await save(), 'SHAPETEXT')).toBe(1)
  })

  it('stays in a table inside a cell', async () => {
    const typed = await open(NESTED)
    type(typed.editor, '')
    expect(count(await typed.save(), 'SHAPETEXT')).toBe(2)

    const formatted = await open(NESTED)
    bold(formatted.editor, 'side')
    const xml = await formatted.save()
    expect(count(xml, 'SHAPETEXT')).toBe(2)
    expect(count(xml, '<w:tbl>')).toBe(2)
  })
})
