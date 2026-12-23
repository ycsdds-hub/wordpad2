// wordpad2 fork: the calculation table: what the file keeps, and hand edits in the text's table
import { afterAll, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import {
  cellFromText,
  parseCalcSheet,
  withTextEdits,
  type CalcSheet,
} from '../src/renderer/calc/calcSheet'
import { calcTableAt, putCalcTable, tableText } from '../src/renderer/editor/calcTable'
import { buildExtensions } from '../src/renderer/editor/extensions'
import { redactJson } from '../src/renderer/editor/redact'
import { buildSourceMap, spliceMarkdown } from '../src/renderer/markdown/sourceSplice'

const editors: Editor[] = []
afterAll(() => editors.forEach((e) => e.destroy()))

function open(source: string): Editor {
  const editor = new Editor({
    extensions: buildExtensions({
      slashController: {
        onOpen: () => {},
        onUpdate: () => {},
        onKeyDown: () => false,
        onClose: () => {},
      },
      slashItems: () => [],
    }),
    content: '',
  })
  editors.push(editor)
  editor.commands.setContent(source, { contentType: 'markdown' })
  return editor
}

const SHEET: CalcSheet = {
  v: 1,
  rows: [
    ['품목', '값'],
    ['연필 | -- 펜 -->', 1000],
    ['*합계*', ['=SUM(B2:B2)', '1,000', '#,##0']],
  ],
}

function firstCalc(editor: Editor) {
  let at = -1
  editor.state.doc.descendants((node, pos) => {
    if (at < 0 && node.attrs.calc) at = pos
  })
  return at < 0 ? null : calcTableAt(editor, at + 2)
}

describe('a calculation table in the file', () => {
  it('is a plain table under a comment, and comes back with its formulas', () => {
    const editor = open('앞\n')
    putCalcTable(editor, SHEET, null)
    const md = editor.getMarkdown()
    expect(md.match(/-->/g)).toHaveLength(1) // only the comment's own end
    expect(md.split('\n').some((l) => /^\| \S*합계\S*\s*\| 1,000\s*\|$/.test(l))).toBe(true)

    const again = open(md)
    const table = firstCalc(again)!
    expect(parseCalcSheet(table.node.attrs.calc as string)).toEqual(SHEET)
    expect(withTextEdits(SHEET, tableText(table.node))).toEqual({ sheet: SHEET, lost: [] })
    expect(again.getMarkdown()).toBe(md)
  })

  it('stays byte for byte when something else is edited', () => {
    const source =
      '글\n\n<!-- wp-calc {"v":1,"rows":[["a"],[["=1+1","2",""]]]} -->\n| a |\n|---|\n| 2 |\n\n끝\n'
    const editor = open(source)
    const map = buildSourceMap(editor, editor.state.doc, source)!
    expect(firstCalc(editor)).not.toBeNull()
    editor.commands.insertContentAt(1, '새 ')
    expect(spliceMarkdown(editor, editor.state.doc, map)).toBe(source.replace('글', '새 글'))
  })

  it('is left an ordinary table when the comment is not ours or is broken', () => {
    const table = '| a |\n| --- |\n| 2 |\n'
    for (const json of ['{"v":2,"rows":[["a"]]}', '{"v":1,"rows":[["a"],[]]}', '{oops}']) {
      const editor = open(`<!-- wp-calc ${json} -->\n${table}`)
      expect(editor.isEmpty).toBe(false)
      expect(firstCalc(editor)).toBeNull()
    }
  })

  it('never sends the kept cells to a model', () => {
    const editor = open('')
    putCalcTable(editor, SHEET, null)
    expect(JSON.stringify(redactJson(editor.getJSON()))).not.toContain('SUM(B2')
  })
})

describe('putting a changed sheet back', () => {
  it('replaces the table in one undo step and keeps the formatting of unchanged cells', () => {
    const editor = open(
      '<!-- wp-calc {"v":1,"rows":[["a","b"],[1,["=A2*2","2",""]]]} -->\n| **a** | b |\n| --- | --: |\n| 1 | 2 |\n',
    )
    const before = editor.getJSON()
    const next: CalcSheet = {
      v: 1,
      rows: [
        ['a', 'b'],
        [5, ['=A2*2', '10', '']],
        ['새', ''],
      ],
    }
    putCalcTable(editor, next, firstCalc(editor))
    const md = editor.getMarkdown()
    expect(md).toContain('**a**')
    expect(md).toMatch(/\| 5\s*\|\s*10\s*\|/)
    expect(md).toMatch(/-+:/)
    editor.commands.undo()
    expect(editor.getJSON()).toEqual(before)
  })

  it('goes after the block with the cursor, never inside a table', () => {
    const editor = open('| x | y |\n| --- | --- |\n| 1 | 2 |\n')
    editor.commands.setTextSelection(4)
    putCalcTable(editor, SHEET, null)
    const names: string[] = []
    editor.state.doc.forEach((n) => names.push(n.type.name))
    expect(names.slice(0, 2)).toEqual(['table', 'table'])
  })
})

describe('a table edited by hand in the text', () => {
  const kept: CalcSheet = { v: 1, rows: [['a'], [1], [['=A2+1', '2', '']]] }

  it('gives its values to the sheet; an untouched formula stays a formula', () => {
    expect(withTextEdits(kept, [['a'], ['7'], ['2']])).toEqual({
      sheet: { v: 1, rows: [['a'], [7], [['=A2+1', '2', '']]] },
      lost: [],
    })
  })

  it('names the formulas that were typed over or whose rows moved', () => {
    expect(withTextEdits(kept, [['a'], ['1'], ['9']]).lost).toEqual(['A3'])
    const moved = withTextEdits(kept, [['a'], ['1'], ['5'], ['2']])
    expect(moved.lost).toEqual(['A3'])
    expect(moved.sheet.rows).toEqual([['a'], [1], [5], [2]])
  })

  it('reads numbers the way a spreadsheet does and leaves the rest as text', () => {
    expect(cellFromText('1,234.50')).toEqual([1234.5, '1,234.50', '#,##0.00'])
    expect(cellFromText('12%')).toEqual([0.12, '12%', '0%'])
    expect(cellFromText('-3')).toBe(-3)
    for (const text of ['007', '010-1234', '1,23', '=A1', '', '1234567890123456'])
      expect(cellFromText(text)).toBe(text)
  })
})
