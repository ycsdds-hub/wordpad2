import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { addRowAfter } from '@tiptap/pm/tables'
import JSZip from 'jszip'
import { parseDocx, saveDocx } from '@genoffice/docx-engine'
import { editorExtensions } from '../src/renderer/editor/extensions'
import { blocksToPmDoc, pmDocToSavePlan, type PmNode } from '../src/renderer/editor/convert'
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
function type(from: string, to: string) {
  const el = spot(from)!
  const span = [...el.querySelectorAll('*')].reverse().find((n) => n.textContent === from) ?? el
  span.textContent = to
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

  it('does not offer a paragraph whose link the typing would drop', async () => {
    await open()
    expect(spot('LINK')).toBeUndefined()
    expect(spot('MID')).toBeDefined()
  })
})
