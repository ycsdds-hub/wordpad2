/** wordpad2 fork: a shape goes with its table cell through cut, copy and paste */
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { CellSelection } from '@tiptap/pm/tables'
import { parseDocx, saveDocx } from '@genoffice/docx-engine'
import JSZip from 'jszip'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildDocx } from '../../../packages/docx-engine/tests/helpers/build-docx'
import { forgetCopiedShapes, picturesOfCopies } from '../src/renderer/editor/cell-shapes'
import {
  blocksToPmDoc,
  pmDocOptions,
  pmDocToSavePlan,
  type PmNode,
} from '../src/renderer/editor/convert'
import { editorExtensions } from '../src/renderer/editor/extensions'
import { mergeCells } from '../src/renderer/editor/table-ops'

const p = (text: string, more = '') =>
  `<w:p>${text ? `<w:r><w:t>${text}</w:t></w:r>` : ''}${more}</w:p>`
const cell = (inner: string) =>
  `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${inner}</w:tc>`
const row = (...cells: string[]) => `<w:tr>${cells.map(cell).join('')}</w:tr>`
const table = (...rows: string[]) =>
  '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>' +
  `<w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid>${rows.join('')}</w:tbl>`
const shape = (extra = '') =>
  '<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="1" ' +
  'behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>' +
  '<wp:positionH relativeFrom="column"><wp:posOffset>0</wp:posOffset></wp:positionH>' +
  '<wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>' +
  '<wp:extent cx="1000000" cy="400000"/><wp:wrapNone/><wp:docPr id="7" name="S"/>' +
  '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
  '<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">' +
  '<wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:cNvSpPr/>' +
  `<wps:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${extra}</wps:spPr>` +
  `<wps:txbx><w:txbxContent>${p('SHAPETEXT')}</w:txbxContent></wps:txbx><wps:bodyPr/>` +
  '</wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>'
const PICTURE =
  '<a:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId77"/></a:blipFill>'
const BODY = table(row(p('A', shape()), p('B')), row(p('C'), p('D'))) + p('after')

// jsdom has none, and ProseMirror's pasteHTML makes one
vi.stubGlobal('ClipboardEvent', Event)

const editors: Editor[] = []
afterEach(() => {
  editors.splice(0).forEach((editor) => editor.destroy())
  forgetCopiedShapes()
})

async function open(bodyXml = BODY, more: Partial<Parameters<typeof buildDocx>[0]> = {}) {
  const file = await buildDocx({ bodyXml, ...more })
  const source = await JSZip.loadAsync(file)
  let parsed = await parseDocx(file)
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: editorExtensions,
    content: blocksToPmDoc(parsed.blocks, undefined, pmDocOptions(parsed)) as never,
  })
  editors.push(editor)
  let ids: Array<string | null> = []
  let xml = ''
  let zip = new JSZip()
  /** saves, then reloads from the saved bytes as the app does */
  const save = async () => {
    const plan = pmDocToSavePlan(editor.getJSON() as PmNode, parsed.blocks)
    const bytes = await saveDocx(parsed, plan.saveBlocks, { newPictures: picturesOfCopies() })
    zip = await JSZip.loadAsync(bytes)
    parsed = await parseDocx(bytes)
    editor.commands.setContent(
      blocksToPmDoc(parsed.blocks, undefined, pmDocOptions(parsed)) as never,
    )
    xml = await zip.file('word/document.xml')!.async('string')
    const dom = new DOMParser().parseFromString(xml, 'application/xml')
    expect(dom.querySelector('parsererror')).toBe(null)
    ids = [...dom.getElementsByTagName('wp:docPr')].map((el) => el.getAttribute('id'))
    /** per cell, its own text and that of its shapes */
    return [...dom.getElementsByTagName('w:tc')].map((tc) =>
      [...tc.getElementsByTagName('w:t')].map((t) => t.textContent).join(''),
    )
  }
  return { editor, save, ids: () => ids, xml: () => xml, zip: () => zip, source: () => source }
}

const posOf = (editor: Editor, text: string) => {
  let found = -1
  editor.state.doc.descendants((node, pos) => {
    if (found < 0 && node.isText && node.text === text) found = pos
  })
  expect(found).toBeGreaterThan(0)
  return found
}
function select(editor: Editor, from: string, to = from) {
  const at = (text: string) => editor.state.doc.resolve(posOf(editor, text)).before(-1)
  const selection = CellSelection.create(editor.state.doc, at(from), at(to))
  editor.view.dispatch(editor.state.tr.setSelection(selection as never))
}
const caret = (editor: Editor, text: string) =>
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.create(editor.state.doc, posOf(editor, text))),
  )
/** what ProseMirror puts on the clipboard */
const copy = (editor: Editor) =>
  editor.view.serializeForClipboard(editor.state.selection.content()).dom.innerHTML
function cut(editor: Editor) {
  const html = copy(editor)
  editor.view.dispatch(editor.state.tr.deleteSelection().setMeta('uiEvent', 'cut'))
  return html
}
const boxes = (editor: Editor) => {
  let n = 0
  editor.state.doc.descendants((node) => void (node.type.name === 'docCellBoxes' && n++))
  return n
}

describe('a shape whose cell is cut or copied', () => {
  it('moves to the cell it is pasted into', async () => {
    const { editor, save } = await open()
    expect(boxes(editor)).toBe(1)
    select(editor, 'A')
    const html = cut(editor)
    expect(boxes(editor)).toBe(0)
    caret(editor, 'D')
    editor.view.pasteHTML(html)
    expect(boxes(editor)).toBe(1)
    expect(await save()).toEqual(['', 'B', 'C', 'ASHAPETEXT'])
  })

  it('moves to a new table when pasted outside one', async () => {
    const { editor, save } = await open()
    select(editor, 'A', 'B')
    const html = cut(editor)
    caret(editor, 'after')
    editor.view.pasteHTML(html)
    expect((await save()).filter((text) => text?.includes('SHAPETEXT'))).toEqual(['ASHAPETEXT'])
  })

  it('is still pasted after the file was saved without it', async () => {
    const { editor, save } = await open()
    select(editor, 'A')
    const html = cut(editor)
    expect(await save()).toEqual(['', 'B', 'C', 'D'])
    caret(editor, 'D')
    editor.view.pasteHTML(html)
    expect(await save()).toEqual(['', 'B', 'C', 'ASHAPETEXT'])
  })

  it('is doubled by a copy, each with an id of its own', async () => {
    const { editor, save, ids } = await open()
    select(editor, 'A')
    const html = copy(editor)
    for (const text of ['D', 'B']) {
      caret(editor, text)
      editor.view.pasteHTML(html)
    }
    expect(await save()).toEqual(['ASHAPETEXT', 'ASHAPETEXT', 'C', 'ASHAPETEXT'])
    expect(new Set(ids()).size).toBe(3)
  })

  it('moves with a merged cell', async () => {
    const { editor, save } = await open()
    select(editor, 'B', 'A')
    mergeCells(editor.state, editor.view.dispatch)
    const html = cut(editor)
    caret(editor, 'after')
    editor.view.pasteHTML(html)
    expect((await save()).filter((text) => text.includes('SHAPETEXT'))).toEqual(['ASHAPETEXTB'])
  })

  it('comes back with undo', async () => {
    const { editor, save } = await open()
    select(editor, 'A')
    cut(editor)
    editor.commands.undo()
    expect(await save()).toEqual(['ASHAPETEXT', 'B', 'C', 'D'])
  })

  it('keeps the list numbers inside the shape within its own document', async () => {
    const numPr = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'
    const listed = BODY.replace(/(<w:txbxContent><w:p>)/, `$1<w:pPr>${numPr}</w:pPr>`)
    expect(listed).toContain(numPr)
    const { editor, save, xml } = await open(listed)
    select(editor, 'A')
    const html = copy(editor)
    caret(editor, 'D')
    editor.view.pasteHTML(html)
    await save()
    expect(xml().split('<w:numPr>')).toHaveLength(3)
  })

  it('goes into another document, and declares the names it uses', async () => {
    const first = await open()
    select(first.editor, 'A')
    const html = copy(first.editor)
    forgetCopiedShapes()
    const { editor, save } = await open(table(row(p('B'), p('D'))))
    caret(editor, 'D')
    editor.view.pasteHTML(html)
    expect(await save()).toEqual(['B', 'ASHAPETEXT'])
    expect(boxes(editor)).toBe(1)
  })

  it('goes into another document as its text when it needs a part of its own file', async () => {
    const first = await open(BODY.replace(shape(), shape(PICTURE)))
    select(first.editor, 'A')
    const html = copy(first.editor)
    forgetCopiedShapes()
    const { editor, save } = await open(table(row(p('B'), p('D'))))
    caret(editor, 'D')
    editor.view.pasteHTML(html)
    expect(await save()).toEqual(['B', 'SHAPETEXTA'])
  })

  it('takes its picture, its link and a table with a picture into another document', async () => {
    const link = '<w:hyperlink r:id="rId50"><w:r><w:t>SITE</w:t></w:r></w:hyperlink>'
    const note = '<w:r><w:footnoteReference w:id="2"/></w:r>'
    const filled = shape(PICTURE.replace('rId77', 'rId10')).replace(
      'SHAPETEXT</w:t></w:r>',
      `$&${link}${note}`,
    )
    const photo =
      '<w:r><w:drawing><wp:inline><wp:extent cx="95250" cy="95250"/><wp:docPr id="3" name="P"/>' +
      '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
      '<pic:nvPicPr><pic:cNvPr id="3" name="P"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId10"/>' +
      '<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr/></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
    const first = await open(
      table(row(p('A', filled) + table(row(p('IN', photo + note), p('IN2'))) + p(''), p('B'))),
      {
        withImage: true,
        extraRels:
          '<Relationship Id="rId50" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/?a=1&amp;b=2" TargetMode="External"/>',
      },
    )
    select(first.editor, 'A')
    const html = copy(first.editor)
    await vi.waitFor(() => expect(Object.keys(picturesOfCopies())).toHaveLength(1))
    forgetCopiedShapes()

    const { editor, save, xml, zip } = await open(table(row(p('B'), p('D'))))
    caret(editor, 'D')
    editor.view.pasteHTML(html)
    expect(await save()).toEqual(['B', 'ASHAPETEXTSITEININ2', 'IN', 'IN2'])
    expect(boxes(editor)).toBe(1)
    expect(xml()).toContain('HYPERLINK &quot;https://example.com/?a=1&amp;b=2&quot;')
    expect(xml()).not.toContain('footnoteReference')
    const rels = await zip().file('word/_rels/document.xml.rels')!.async('string')
    const used = [...xml().matchAll(/r:embed="([^"]+)"/g)].map((m) => m[1]!)
    expect(used).toHaveLength(2)
    for (const id of used) {
      const target = new RegExp(`<Relationship [^>]*Id="${id}"[^>]*>`).exec(rels)![0]
      const path = `word/${/Target="([^"]+)"/.exec(target)![1]}`
      const [now, before] = await Promise.all([
        zip().file(path)!.async('base64'),
        first.source().file('word/media/image1.png')!.async('base64'),
      ])
      expect(now).toBe(before)
    }
    // and once more after the file was read again
    expect(await save()).toEqual(['B', 'ASHAPETEXTSITEININ2', 'IN', 'IN2'])
  })

  it('is not taken from HTML the app did not copy', async () => {
    const { editor, save } = await open()
    caret(editor, 'D')
    editor.view.pasteHTML('<table><tr><td data-orig-cell="0:0:0"><p>X</p></td></tr></table>')
    expect(await save()).toEqual(['ASHAPETEXT', 'B', 'C', 'X'])
  })

  it('is pasted as its text once a save dropped the picture it refers to', async () => {
    const { editor, save } = await open(BODY.replace(shape(), shape(PICTURE)))
    select(editor, 'A')
    const html = cut(editor)
    await save()
    caret(editor, 'D')
    editor.view.pasteHTML(html)
    expect(await save()).toEqual(['', 'B', 'C', 'SHAPETEXTA'])
  })
})

describe('a table inside a cell that is cut or copied', () => {
  const NESTED = table(
    row(p('A') + table(row(p('IN1'), p('IN2'))) + p(''), p('B')),
    row(p('C'), p('D')),
  )

  it('moves within the document', async () => {
    const doc = await open(NESTED + p('after'))
    select(doc.editor, 'A')
    const html = cut(doc.editor)
    caret(doc.editor, 'D')
    doc.editor.view.pasteHTML(html)
    // outer cells, each followed by the cells of the table inside it
    expect(await doc.save()).toEqual(['', 'B', 'C', 'AIN1IN2', 'IN1', 'IN2'])
  })

  it('goes into another document', async () => {
    const first = await open(NESTED)
    select(first.editor, 'A')
    const html = copy(first.editor)
    forgetCopiedShapes()
    const second = await open(table(row(p('B'), p('D'))))
    caret(second.editor, 'D')
    second.editor.view.pasteHTML(html)
    expect(await second.save()).toEqual(['B', 'AIN1IN2', 'IN1', 'IN2'])
  })
})
