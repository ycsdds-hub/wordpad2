import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { addRowAfter } from '@tiptap/pm/tables'
import JSZip from 'jszip'
import { parseDocx, saveDocx, type Run, type TableModel } from '@genoffice/docx-engine'
import { editorExtensions } from '../src/renderer/editor/extensions'
import { blocksToPmDoc, pmDocToSavePlan, type PmNode } from '../src/renderer/editor/convert'
import { editedParas, readNestedEdits } from '../src/renderer/editor/nested-table-edit'
import { buildDocx } from '../../../packages/docx-engine/tests/helpers/build-docx'

const p = (text: string) => `<w:p><w:r><w:rPr><w:b/></w:rPr><w:t>${text}</w:t></w:r></w:p>`
const LINK = `<w:p><w:hyperlink w:anchor="x"><w:r><w:t>LINK</w:t></w:r></w:hyperlink></w:p>`
const table = (...cells: string[]) =>
  `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid>${'<w:gridCol w:w="2000"/>'.repeat(cells.length)}</w:tblGrid>` +
  `<w:tr>${cells.map((c) => `<w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/></w:tcPr>${c}</w:tc>`).join('')}</w:tr></w:tbl>`
const DEEP = table(p('D1'), p('D2'))
const BODY = table(
  p('OUT') + table(p('MID') + LINK + table(p('IN') + DEEP + p('')) + p('AFTER'), p('M2')) + p(''),
  p('B'),
)

let editor: Editor
afterEach(() => {
  editor.destroy()
  document.body.innerHTML = ''
})

async function open(bodyXml = BODY) {
  const parsed = await parseDocx(await buildDocx({ bodyXml }))
  const element = document.createElement('div')
  document.body.append(element)
  editor = new Editor({
    element,
    extensions: editorExtensions,
    content: blocksToPmDoc(parsed.blocks) as never,
  })
  const save = async () => {
    window.dispatchEvent(new Event('ai-docs-commit-tables'))
    const plan = pmDocToSavePlan(editor.getJSON() as PmNode, parsed.blocks)
    const zip = await JSZip.loadAsync(await saveDocx(parsed, plan.saveBlocks))
    return /<w:tbl>.*<\/w:tbl>/s.exec(await zip.file('word/document.xml')!.async('string'))![0]
  }
  return { save }
}

/** the innermost editable element showing exactly `text`, as a click there finds it */
function spot(text: string): HTMLElement | undefined {
  return [
    ...editor.view.dom.querySelectorAll<HTMLElement>('.doc-nested-table [contenteditable="true"]'),
  ].find((el) => el.textContent === text)
}
/** what the browser does to an element that is typed in, down to the events */
function type(from: string, to: string | [string, string]) {
  const el = spot(from)!
  el.dispatchEvent(new Event('beforeinput', { bubbles: true }))
  const block = el.tagName === 'TD' ? el.querySelector('div')! : el
  for (const text of [to].flat().slice(1)) {
    const more = block.cloneNode() as HTMLElement
    more.textContent = text
    block.after(more)
  }
  block.textContent = [to].flat()[0]!
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('typing in tables three and four deep', () => {
  it('changes only the typed text, in the innermost cell and beside a deeper table', async () => {
    const { save } = await open()
    type('D2', 'NEWD')
    type('AFTER', 'NEWA')
    type('IN', 'NEWI')
    type('M2', 'NEWM')
    const plain = (xml: string) => xml.replace(/ xml:space="preserve"/g, '')
    expect(plain(await save())).toBe(
      BODY.replace('D2', 'NEWD')
        .replace('AFTER', 'NEWA')
        .replace('>IN<', '>NEWI<')
        .replace('M2', 'NEWM'),
    )
  })

  it('leaves the file alone when nothing was typed', async () => {
    const { save } = await open()
    expect(await save()).toBe(BODY)
  })

  it('keeps the typing when the outer table is written anew', async () => {
    const { save } = await open()
    type('D2', 'NEWD')
    type('MID', 'NEWM')
    window.dispatchEvent(new Event('ai-docs-commit-tables'))
    let at = -1
    editor.state.doc.descendants((n, pos) => {
      if (n.isText && n.text === 'B') at = pos
    })
    editor.commands.setTextSelection(at)
    addRowAfter(editor.state, editor.view.dispatch)
    const texts = [...(await save()).matchAll(/<w:t(?: [^>]*)?>([^<]*)/g)].map((m) => m[1])
    expect(texts).toEqual(['OUT', 'NEWM', 'LINK', 'IN', 'D1', 'NEWD', 'AFTER', 'M2', 'B'])
  })

  it('types beside a link and keeps it', async () => {
    const { save } = await open()
    type('LINK', 'LINK more')
    const xml = await save()
    expect(xml).toMatch(/<w:hyperlink [^>]*w:anchor="x"[^>]*>(?:(?!<\/w:hyperlink>).)*LINK<\/w:t>/)
    expect(xml).toMatch(/<\/w:hyperlink><w:r>(?:(?!<w:r>).)* more<\/w:t>/)
  })

  it('keeps every look in a cell when a word in it changes and a paragraph is split', async () => {
    const run = (text: string, look: string) =>
      `<w:r><w:rPr>${look}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`
    const mixed = `<w:p>${run('bold ', '<w:b/>')}${run('red ', '<w:color w:val="FF0000"/>')}${run('italic', '<w:i/>')}</w:p>`
    const { save } = await open(table(table(mixed, p('x')) + p('')))
    type('bold red italic', 'bold deep red italic')
    type('bold deep red italic', ['bold deep red', 'italic'])
    const xml = await save()
    const looks = [...xml.matchAll(/<w:r>(?:<w:rPr>(.*?)<\/w:rPr>)?<w:t[^>]*>([^<]*)/g)].map(
      (m) => `${m[2]}|${/<w:(b|i|color)\b/.exec(m[1] ?? '')?.[1] ?? ''}`,
    )
    expect(looks).toEqual(['bold deep |b', 'red|color', 'italic|i', 'x|b', '|b'])
  })
})

describe('a nested cell drawn with other blocks than its paragraphs', () => {
  const td = document.createElement('td')
  td.innerHTML = '<div>one</div><div>two</div>'
  const table = document.createElement('table')
  table.append(document.createElement('tr'))
  table.rows[0]!.append(td)
  const cell = { paras: ['one'], richParas: [{ runs: [{ text: 'one' }] }] }
  const model = { rows: [[cell]] } as unknown as TableModel

  it('takes the texts as they are drawn', () => {
    const steps = new Map([[td, [['one', 'more']]]])
    const next = readNestedEdits(table, model, steps, () => ['one', 'two'])
    expect(next.rows[0]![0]!.paras).toEqual(['one', 'two'])
  })
})

describe('editedParas', () => {
  const look = (paras: ReturnType<typeof editedParas>) =>
    paras.map((para) => para.runs.map((r) => (r.image ? '[pic]' : r.text) + (r.bold ? '*' : '')))
  const image = { text: '', image: { xml: '<x/>' } } as unknown as Run
  const paras = [
    { runs: [{ text: 'one ', bold: true }, image, { text: 'two' }] },
    { runs: [{ text: 'three' }] },
  ]

  it('keeps a picture on either side of the typing', () => {
    expect(look(editedParas(paras, ['one two', 'three'], ['one 2', 'three']))).toEqual([
      ['one *', '[pic]', '2'],
      ['three'],
    ])
    expect(look(editedParas(paras, ['one two', 'three'], ['1 two', 'three']))).toEqual([
      ['1 *', '[pic]', 'two'],
      ['three'],
    ])
  })
  it('joins and empties paragraphs', () => {
    expect(look(editedParas(paras, ['one two', 'three'], ['one twothree']))).toEqual([
      ['one *', '[pic]', 'twothree'],
    ])
    expect(look(editedParas([paras[1]!], ['three'], ['']))).toEqual([['']])
  })
  it('does not write a drawn list mark, nor lose a tab the drawing lacks', () => {
    expect(look(editedParas([{ runs: [{ text: 'item' }] }], ['1. item'], ['1. items']))).toEqual([
      ['items'],
    ])
    expect(look(editedParas([{ runs: [{ text: 'a\tb' }] }], ['ab'], ['abc']))).toEqual([['a\tbc']])
  })
})
