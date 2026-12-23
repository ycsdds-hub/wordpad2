import { beforeEach, describe, expect, it } from 'vitest'
import {
  createBlankPptx,
  openPptx,
  readTableCalc,
  savePptx,
  type OpenedPptx,
  type TableElement,
} from '@genoffice/pptx-engine'
import { opVocabulary } from '../src/op-docs'
import { runTxn } from '../src/ops/executor'
import '../src/ops/index'

const SUM = JSON.stringify(['=SUM(B1:B2)', '3,500', '#,##0'])
const ROWS = [
  [{ text: '매출 <A&B>' }, { text: '1,000' }],
  [{ text: '비용' }, { text: '2,500' }],
  [{ text: '합계' }, { text: '3,500', calc: SUM }],
]
let opened: OpenedPptx
let id: string
const table = () => opened.deck.slides[0]!.elements.find((e) => e.id === id) as TableElement
const cells = () => readTableCalc(opened.deck.slides[0]!, id)!
const run = (op: Record<string, unknown> & { op: string }) => {
  const r = runTxn(opened, { ops: [{ target: { slide: 0, el: id }, ...op }] })
  const after = r.records?.[0]?.after as { elementId?: string } | undefined
  if (r.applied && after?.elementId) id = after.elementId
  return r
}

beforeEach(async () => {
  opened = await openPptx(await createBlankPptx())
  const r = runTxn(opened, {
    ops: [
      {
        op: 'addTable',
        target: { slide: 0 },
        rows: 2,
        cols: 2,
        offset: { x: 0, y: 0, cx: 1828800, cy: 914400 },
      },
    ],
  })
  id = r.records![0]!.created![0]!
})

describe('setTableCalc', () => {
  it('sizes the table, writes it, and keeps the formulas through a save', async () => {
    expect(run({ op: 'setTableCalc', rows: ROWS }).applied).toBe(true)
    opened = await openPptx(await savePptx(opened))
    id = opened.deck.slides[0]!.elements.find((e) => e.type === 'table')!.id
    expect(cells().map((row) => row.map((c) => c.text))).toEqual(
      ROWS.map((row) => row.map((c) => c.text)),
    )
    expect(cells()[2]![1]!.calc).toBe(SUM)
    expect(
      cells()
        .flat()
        .filter((c) => c.calc),
    ).toHaveLength(1)
  })

  it('touches only the cells that differ', () => {
    run({ op: 'setTableCalc', rows: ROWS })
    const before = table().anchor.originalXml
    run({ op: 'setTableCalc', rows: ROWS })
    expect(table().anchor.originalXml).toBe(before)
    run({ op: 'setTableCalc', rows: ROWS.map((row) => row.map(({ text }) => ({ text }))) })
    expect(table().anchor.originalXml).not.toContain('wordpad2')
    expect(table().anchor.originalXml).not.toContain('<a:tcPr><a:extLst>')
  })

  it('keeps the formula when the cell is styled, and not in a row copied from it', () => {
    run({ op: 'setTableCalc', rows: ROWS })
    const style = { shadingColor: '#FF0000', borderColor: '#00FF00', borderPreset: 'all' }
    expect(run({ op: 'setTableStyle', ...style }).applied).toBe(true)
    expect(run({ op: 'setTableCellAnchor', row: 2, col: 1, anchor: 'middle' }).applied).toBe(true)
    expect(run({ op: 'tableStructure', kind: 'insert-row', index: 2 }).applied).toBe(true)
    expect(cells()[2]![1]!.calc).toBe(SUM)
    expect(cells()[3]).toEqual([
      { text: '', calc: null },
      { text: '', calc: null },
    ])
  })

  it('new columns share the width of the table; new cells look like the last ones', () => {
    run({
      op: 'setTableCell',
      row: 1,
      col: 1,
      paragraphs: [{ runs: [{ text: 'x', bold: true, fontSize: 30 }] }],
    })
    run({ op: 'setTableCalc', rows: ROWS.map((row) => [...row, { text: '9' }]) })
    expect(table().transform.offset.cx).toBe(1828800)
    expect(table().colWidths).toHaveLength(3)
    expect(table().rows[2]![2]!.text!.paragraphs[0]!.runs[0]).toMatchObject({
      text: '9',
      bold: true,
      fontSize: 30,
    })
  })

  it('refuses merged cells, uneven rows and too many of them, and changes nothing', () => {
    const before = table().anchor.originalXml
    expect(run({ op: 'setTableCalc', rows: [[{ text: '1' }], []] }).applied).toBe(false)
    const many = Array.from({ length: 76 }, () => [{ text: '1' }])
    expect(run({ op: 'setTableCalc', rows: many }).applied).toBe(false)
    expect(table().anchor.originalXml).toBe(before)
    run({ op: 'tableMerge', kind: 'merge-right', row: 0, col: 0 })
    expect(run({ op: 'setTableCalc', rows: ROWS }).applied).toBe(false)
  })

  it('is not offered to the AI', () => {
    expect(opVocabulary()).toContain('tableStructure')
    expect(opVocabulary()).not.toContain('setTableCalc')
  })
})
