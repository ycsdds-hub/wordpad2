// wordpad2 fork: the calculation table (계산표) of the Word editor
import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import JSZip from 'jszip'
import { parseDocx, saveDocx } from '@genoffice/docx-engine'
import type { CalcCell, CalcSheet } from '@genoffice/ui/calc-sheet'
import { buildDocx } from '../../../packages/docx-engine/tests/helpers/build-docx'
import {
  cellOfField,
  fieldOfCell,
  hasCalcField,
  putCalcTable,
  readCalcTable,
  tableAround,
  type CalcTable,
} from '../src/renderer/calc/calcTable'
import { blocksToPmDoc, pmDocToSavePlan, type PmNode } from '../src/renderer/editor/convert'
import { editorExtensions } from '../src/renderer/editor/extensions'

const sheetOf = (...rows: CalcCell[][]): CalcSheet => ({ v: 1, rows })
const SUM: CalcCell = ['=SUM(A2:A3)', '3,500', '#,##0']
const BASIC = sheetOf(['값'], [1000], [[2500, '2,500', '#,##0']], [SUM])

const editors: Editor[] = []
afterEach(() => editors.splice(0).forEach((e) => e.destroy()))

async function open(bytes: Uint8Array) {
  const parsed = await parseDocx(bytes)
  const editor = new Editor({
    element: document.createElement('div'),
    extensions: editorExtensions,
    content: blocksToPmDoc(parsed.blocks) as never,
  })
  editors.push(editor)
  const save = async () => {
    const plan = pmDocToSavePlan(editor.getJSON() as PmNode, parsed.blocks)
    return saveDocx(parsed, plan.saveBlocks)
  }
  return { editor, save }
}
const xmlOf = async (bytes: Uint8Array) =>
  (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string')
const p = (t: string) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`
const tables = (editor: Editor): CalcTable[] => {
  const found: CalcTable[] = []
  editor.state.doc.forEach((node, pos) => {
    if (node.type.name === 'docTable') found.push({ pos, node })
  })
  return found
}
const put = (editor: Editor, sheet: CalcSheet, target: CalcTable | null = null) =>
  editor.view.dispatch(putCalcTable(editor.state, sheet, target))
const texts = (table: CalcTable) =>
  readCalcTable(table.node)!.sheet.rows.map((r) => r.map((c) => (Array.isArray(c) ? c[1] : c)))

describe('the field of a cell', () => {
  it('leaves to Word only what Word calculates to the same value', () => {
    const field = (cell: CalcCell, ...more: CalcCell[]) =>
      fieldOfCell(cell, sheetOf([cell, ...more]))
    expect(field(SUM)).toBe('=SUM(A2:A3) \\# "#,##0"')
    expect(field(['=A1*2+ROUND(B2/3,1)', '5', ''])).toBe('=A1*2+ROUND(B2/3,1)')
    for (const formula of [
      '=VLOOKUP(A1,B1:C3,2)',
      '=$A$1+1',
      '=A1&"x"',
      '=NOW()',
      '=SUM(A:A)',
      '=A1%',
    ])
      expect(field([formula, '1', ''])).toMatch(/^ADDIN WPCALC /)
    expect(field(SUM, [0.1, '10%', '0%'])).toMatch(/^ADDIN WPCALC /)
  })

  it('keeps a typed value only when its text does not say it', () => {
    const field = (cell: CalcCell) => fieldOfCell(cell, sheetOf([cell]))
    expect(field(1000)).toBeNull()
    expect(field('이름')).toBeNull()
    expect(field([2500, '2,500', '#,##0'])).toBeNull()
    expect(field([1234.567, '1,235', '#,##0'])).toMatch(/^ADDIN WPCALC /)
    expect(field('1234')).toMatch(/^ADDIN WPCALC /)
  })

  it('reads back what it wrote, and lets edited text win over a kept value', () => {
    const cells: CalcCell[] = [
      SUM,
      ['=IF(A1>1,"a\\b","")', 'a\\b', ''],
      [1234.567, '1,235', '#,##0'],
    ]
    for (const cell of cells)
      expect(cellOfField(fieldOfCell(cell, sheetOf([cell]))!, (cell as string[])[1]!)).toEqual(cell)
    expect(cellOfField(fieldOfCell(cells[2]!, sheetOf([cells[2]!]))!, '7')).toBe(7)
  })

  it('does not take the fields of others', () => {
    for (const instr of [
      'PAGE',
      'DATE \\@ "yyyy"',
      '=SUM(ABOVE)',
      '=total*2',
      'ADDIN ZOTERO_ITEM {}',
    ])
      expect(cellOfField(instr, '1')).toBeNull()
    expect(cellOfField(' =SUM(A1:A2) \\# 0.00 ', '3.00')).toEqual(['=SUM(A1:A2)', '3.00', '0.00'])
  })
})

describe('the table in the document', () => {
  it('comes back from a saved file with its formulas', async () => {
    const { editor, save } = await open(await buildDocx({ bodyXml: p('앞') + p('뒤') }))
    editor.commands.setTextSelection(2)
    const kept: CalcCell = ['=VLOOKUP("a<b",A1:A2,1)', 'x & y', '']
    const sheet = sheetOf(
      ['값', '비고'],
      [1000, kept],
      [2500, ''],
      [SUM, [1234.567, '1,235', '#,##0']],
    )
    put(editor, sheet)
    const bytes = await save()
    const xml = await xmlOf(bytes)
    expect(xml).toContain('=SUM(A2:A3) \\# "#,##0"')
    const again = await open(bytes)
    const [table] = tables(again.editor)
    expect(hasCalcField(table!.node)).toBe(true)
    expect(readCalcTable(table!.node)).toEqual({ sheet, lost: [] })
    // opened and put back unchanged, nothing in the document changes
    const before = again.editor.state.doc
    put(again.editor, sheet, table)
    expect(again.editor.state.doc.eq(before)).toBe(true)
  })

  it('changes only the cells that differ and keeps how they look', async () => {
    const cell = (t: string) =>
      `<w:tc><w:p><w:pPr><w:jc w:val="right"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>${t}</w:t></w:r></w:p></w:tc>`
    const tbl = `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid><w:tr>${cell('1')}${cell('2')}</w:tr></w:tbl>`
    const { editor, save } = await open(await buildDocx({ bodyXml: tbl + p('끝') }))
    const [table] = tables(editor)
    expect(hasCalcField(table!.node)).toBe(false)
    const first = table!.node.child(0).child(0)
    put(editor, sheetOf([1, ['=A1+4', '5', '']]), table)
    const after = tables(editor)[0]!.node.child(0)
    expect(after.child(0).eq(first)).toBe(true)
    expect(after.child(1).firstChild!.attrs.align).toBe(first.firstChild!.attrs.align)
    expect(after.child(1).firstChild!.firstChild!.marks.map((m) => m.type.name)).toContain('bold')
    const xml = await xmlOf(await save())
    expect(xml.match(/<w:b\/>/g)!.length).toBeGreaterThanOrEqual(2)
    expect(xml).toContain('=A1+4')
  })

  it('grows and shrinks with the sheet, and keeps the empty end of the table', async () => {
    const { editor } = await open(await buildDocx({ bodyXml: p('앞') + p('뒤') }))
    editor.commands.setTextSelection(2)
    put(editor, BASIC)
    const only = () => tables(editor)[0]!
    put(editor, sheetOf(['값', 'b', 'c'], [1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12]), only())
    expect(texts(only())).toEqual([
      ['값', 'b', 'c'],
      [1, 2, 3],
      [4, 5, 6],
      [7, 8, 9],
      [10, 11, 12],
    ])
    put(editor, sheetOf(['값', 'b'], [1, 2]), only())
    expect(texts(only())).toEqual([
      ['값', 'b'],
      [1, 2],
    ])

    put(editor, sheetOf(['a', ''], ['', '']), only())
    expect(texts(only())).toEqual([
      ['a', ''],
      ['', ''],
    ])
    put(editor, sheetOf(['b']), only())
    expect(texts(only())).toEqual([
      ['b', ''],
      ['', ''],
    ])
  })

  it('names a formula that text beside it replaced, and refuses a table it would harm', async () => {
    const field = (instr: string, t: string) =>
      `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>${t}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>`
    const tbl = (inner: string, pr = '') =>
      `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc>${pr}<w:p>${inner}</w:p></w:tc>${pr ? '' : '<w:tc><w:p/></w:tc>'}</w:tr></w:tbl>`
    const { editor } = await open(
      await buildDocx({
        bodyXml:
          tbl(`<w:r><w:t>합계 </w:t></w:r>${field('=1+2', '3')}`) +
          p('') +
          tbl(field('=SUM(LEFT)', '3')) +
          p('') +
          tbl('<w:r><w:t>a</w:t></w:r>', '<w:tcPr><w:gridSpan w:val="2"/></w:tcPr>') +
          p(''),
      }),
    )
    const [beside, foreign, merged] = tables(editor)
    expect(readCalcTable(beside!.node)!.lost).toEqual(['A1'])
    expect(readCalcTable(foreign!.node)).toBeNull()
    expect(readCalcTable(merged!.node)).toBeNull()
  })

  it('goes after a table the cursor is in, with a paragraph between them', async () => {
    const { editor } = await open(await buildDocx({ bodyXml: p('') + p('뒤') }))
    editor.commands.setTextSelection(1)
    put(editor, BASIC)
    const [first] = tables(editor)
    expect(tableAround(editor.state, editor.state.selection.from)!.pos).toBe(first!.pos)
    put(editor, sheetOf([1]))
    const [a, b] = tables(editor)
    expect(b!.pos).toBe(a!.pos + a!.node.nodeSize + 2)
    expect(texts(b!)).toEqual([[1]])
  })
})
