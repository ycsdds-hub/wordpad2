import { describe, expect, it } from 'vitest'
import { dropCellCalc, readCellCalc, writeCellCalc } from '../src/table-calc'

const VALUE = JSON.stringify(['=IF(A1>1,"예 & <b>","$1")', '예\n줄', ''])
const tc = (tcPr: string) => `<a:tc><a:txBody><a:bodyPr/><a:p/></a:txBody>${tcPr}</a:tc>`
const OTHER = '<a:ext uri="{OTHER}"><x/></a:ext>'

describe('the value kept in a table cell', () => {
  it.each([
    ['no tcPr', ''],
    ['an empty tcPr', '<a:tcPr/>'],
    ['attributes', '<a:tcPr marL="0" anchor="ctr"/>'],
    ['a fill', '<a:tcPr><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:tcPr>'],
    [
      'an extension inside the fill',
      `<a:tcPr><a:blipFill><a:blip r:embed="rId1"><a:extLst>${OTHER}</a:extLst></a:blip></a:blipFill></a:tcPr>`,
    ],
    ['an extension of its own', `<a:tcPr><a:noFill/><a:extLst>${OTHER}</a:extLst></a:tcPr>`],
  ])('goes in and out beside %s', (_name, tcPr) => {
    const xml = writeCellCalc(tc(tcPr), VALUE)
    expect(readCellCalc(xml)).toBe(VALUE)
    expect(readCellCalc(writeCellCalc(xml, '[1,"$&",""]'))).toBe('[1,"$&",""]')
    expect(xml).toMatch(/<\/a:ext><\/a:extLst><\/a:tcPr><\/a:tc>$/)
    // the rest of the cell is as it was
    const rest = dropCellCalc(xml).replace('<a:tcPr></a:tcPr>', '')
    expect(rest.replace('></a:tcPr>', '/>')).toBe(
      tc(tcPr).replace('<a:tcPr/>', '').replace('></a:tcPr>', '/>'),
    )
  })

  it('leaves xml without one alone', () => {
    const xml = tc(`<a:tcPr><a:extLst></a:extLst></a:tcPr>`)
    expect(dropCellCalc(xml)).toBe(xml)
    expect(readCellCalc(xml)).toBeNull()
  })
})
