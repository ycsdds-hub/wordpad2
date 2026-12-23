// wordpad2 fork: formulas in table cells stay fields when the file is read
import { describe, expect, it } from 'vitest'
import { generateTableModelXml, parseDocx } from '../src/index'
import { buildDocx } from './helpers/build-docx'

const char = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`
const field = (instr: string, shown: string) =>
  `<w:p>${char('begin')}<w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r>${char('separate')}` +
  `<w:r><w:rPr><w:b/></w:rPr><w:t>${shown}</w:t></w:r>${char('end')}</w:p>`
const table = (...cells: string[]) =>
  `<w:tbl><w:tblPr/><w:tblGrid>${cells.map(() => '<w:gridCol w:w="2000"/>').join('')}</w:tblGrid><w:tr>` +
  `${cells.map((c) => `<w:tc>${c}</w:tc>`).join('')}</w:tr></w:tbl>`

describe('a formula in a table cell', () => {
  const instrs = ['=SUM(ABOVE) \\# "#,##0"', 'ADDIN WPCALC ["=NOW()","1",""]']

  it('is read with its instruction and look, and written back when the table is rebuilt', async () => {
    const doc = await parseDocx(
      await buildDocx({
        bodyXml: table(...instrs.map((i) => field(i, '3')), field('ASK x "y"', '4')),
      }),
    )
    const runs = doc.blocks[0]!.table!.rows[0]!.map((cell) => cell.richParas![0]!.runs![0]!)
    expect(runs.map((r) => [r.instrField, r.text, r.bold])).toEqual([
      [instrs[0], '3', true],
      [instrs[1], '3', true],
      [undefined, '4', true],
    ])
    const xml = generateTableModelXml(doc.blocks[0]!.table!)
    expect(xml.match(/<w:instrText/g)).toHaveLength(2)
    expect(xml.match(/fldCharType="end"/g)).toHaveLength(2)
  })

  it('leaves a formula in a body paragraph as it was', async () => {
    const doc = await parseDocx(await buildDocx({ bodyXml: field('=1+2', '3') }))
    expect(doc.blocks[0]!.runs?.some((r) => r.instrField)).not.toBe(true)
  })
})
