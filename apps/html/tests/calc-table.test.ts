import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import type { CalcSheet } from '@genoffice/ui/calc-sheet'
import { buildProjection } from '../src/renderer/ai/redact'
import { calcTableOps, newCalcTableHtml, readCalcTable } from '../src/renderer/calc/calcTable'
import { compileOps } from '../src/renderer/document/ops'
import { buildParseMap } from '../src/renderer/document/parse-map'
import { applyPatches } from '../src/renderer/document/patch'
import inspector from '../src/renderer/preview/inspector.js?raw'
import { instrumentForPreview } from '../src/renderer/preview/instrument'

const SUM: CalcSheet = {
  v: 1,
  rows: [
    ['매출', 1000],
    ['비용', 2500],
    ['합계', ['=SUM(B1:B2)', '3,500', '#,##0']],
  ],
}
const page = (table: string) => `<!doctype html>\n<body>\n<p>앞</p>\n${table}\n<p>뒤</p>\n</body>`
const read = (text: string) => {
  const map = buildParseMap(text, 1)
  const cell = map.elements.find((e) => e.tag === 'td' || e.tag === 'th')!
  return { map, table: readCalcTable(text, map, cell.sid) }
}
const put = (text: string, sheet: CalcSheet) => {
  const { map, table } = read(text)
  const { patches, errors } = compileOps(text, map, calcTableOps(text, map, table!, sheet))
  expect(errors).toEqual([])
  return applyPatches(text, patches)
}

describe('a calculation table in an HTML page', () => {
  it('comes back from its own markup, and putting it back unchanged writes nothing', () => {
    const text = page(newCalcTableHtml(SUM))
    expect(read(text).table).toMatchObject({ sheet: SUM, lost: [] })
    expect(put(text, SUM)).toBe(text)
  })

  it('rewrites only the cells that differ and keeps the look around the text', () => {
    const text = page(
      '<table><thead><tr><th>항목</th><th>값 &amp; 원</th></tr></thead><tbody>\n' +
        '<tr class="a"><td>가</td><td id="n"><b>10</b></td></tr></tbody></table>',
    )
    const { sheet } = read(text).table!
    expect(sheet.rows).toEqual([
      ['항목', '값 & 원'],
      ['가', 10],
    ])
    const out = put(text, {
      v: 1,
      rows: [sheet.rows[0]!, ['가 < 나', ['=5*4', '20', '']], ['끝', 7]],
    })
    expect(out).toContain('<th>항목</th><th>값 &amp; 원</th>')
    expect(out).toContain('<td>가 &lt; 나</td>')
    expect(out).toMatch(/<td id="n" data-wp-calc="[^"]*=5\*4[^"]*"><b>20<\/b><\/td><\/tr>/)
    expect(out).toContain('\n<tr class="a"><td>끝</td><td>7</td></tr></tbody>')
    expect(read(out).table!.sheet.rows[1]![1]).toEqual(['=5*4', '20', ''])
  })

  it('adds and removes columns and rows at the end', () => {
    const text = page('<table><tr><td>1<td>2<tr><td>3<td>4</table>')
    const wide = put(text, { v: 1, rows: [[1, 2, 9], [3, 4, ''], [5, 6, 7]] }) // prettier-ignore
    expect(read(wide).table!.sheet.rows).toEqual([[1, 2, 9], [3, 4, ''], [5, 6, 7]]) // prettier-ignore
    expect(read(put(wide, { v: 1, rows: [[1, 2]] })).table!.sheet.rows).toEqual([[1, 2]])
  })

  it('takes a value typed over a formula and names the formula', () => {
    const { table } = read(page(newCalcTableHtml(SUM)).replace('>3,500<', '>4,000<'))
    expect(table!.lost).toEqual(['B3'])
    expect(table!.sheet.rows[2]![1]).toEqual([4000, '4,000', '#,##0'])
  })

  it('leaves alone a table that a sheet cannot stand for', () => {
    for (const cells of [
      '<td colspan="2">1</td>',
      '<td><img src="a.png"></td>',
      '<td><table><tr><td>1</td></tr></table></td>',
      '<td>1 <i data-gx-redact="x">2</i></td>',
    ]) {
      const text = page(`<table id="t"><tr>${cells}</tr></table>`)
      const map = buildParseMap(text, 1)
      const sid = map.elements.find((e) => e.tag === 'table')!.sid
      expect(readCalcTable(text, map, sid), cells).toBeNull()
    }
  })

  it('does not tell the AI a hidden value through the attribute', () => {
    const kept = `data-wp-calc="[&quot;=7*591&quot;,&quot;4137&quot;,&quot;&quot;]"`
    for (const cell of [
      `<td ${kept} data-gx-redact="급여">4137</td>`,
      `<td ${kept}><b data-gx-redact="급여">4137</b></td>`,
    ]) {
      const text = page(`<table><tr>${cell}<td>보임</td></tr></table>`)
      const { view } = buildProjection(text, buildParseMap(text, 1))
      expect(view).not.toContain('4137')
      expect(view).not.toContain('591')
      expect(view).toContain('보임')
    }
  })
})

describe('double click in the page', () => {
  const doubleClick = async (table: string) => {
    const source = page(table)
    const map = buildParseMap(source, 1)
    const dom = new JSDOM('<!doctype html>', { runScripts: 'dangerously', pretendToBeVisual: true })
    const doc = dom.window.document
    doc.open()
    doc.write(instrumentForPreview(source, map, inspector) as string)
    doc.close()
    const sent: { type: string; sid?: number }[] = []
    dom.window.addEventListener('message', (e) => sent.push(e.data))
    const td = doc.querySelector('td')!
    td.dispatchEvent(new dom.window.MouseEvent('dblclick', { bubbles: true, cancelable: true }))
    await new Promise((resolve) => setTimeout(resolve, 20))
    dom.window.close()
    const first = map.elements.find((e) => e.tag === 'td')!.sid
    return sent.filter((m) => m.type === 'gx:openCalc').map((m) => m.sid === first)
  }
  it('opens a table that calculates, and no other', async () => {
    expect(await doubleClick(newCalcTableHtml(SUM))).toEqual([true])
    expect(await doubleClick('<table><tr><td>1</td></tr></table>')).toEqual([])
  })
})
