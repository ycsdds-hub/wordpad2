/**
 * wordpad2 fork: a table cell can keep what was typed into it (a formula) beside the text it shows,
 * as an extension of its <a:tcPr>. PowerPoint shows the text and carries the extension along.
 */
import { unescapeXml } from './notes'
import { escapeXmlAttr } from './xml-utils'

const URI = '{7C1F0A52-3B0E-4C57-9E55-5A0B0C0D0E03}'
const EXT_RE = /<a:ext\s[^>]*uri="\{7C1F0A52-3B0E-4C57-9E55-5A0B0C0D0E03\}"[^>]*>[\s\S]*?<\/a:ext>/g

/** the kept value of an <a:tc> slice */
export function readCellCalc(tcXml: string): string | null {
  const v = /\sv="([^"]*)"/.exec(tcXml.match(EXT_RE)?.[0] ?? '')
  return v ? unescapeXml(v[1]!) : null
}

/** xml without the kept values; bytes without any come back as they were */
export function dropCellCalc(xml: string): string {
  if (!xml.includes(URI)) return xml
  return xml.replace(EXT_RE, '').replace(/<a:extLst>\s*<\/a:extLst>/g, '')
}

/** an <a:tc> slice with the value kept, or with none for null */
export function writeCellCalc(tcXml: string, value: string | null): string {
  const xml = dropCellCalc(tcXml)
  if (value === null) return xml
  const ext = `<a:ext uri="${URI}"><wp:calc xmlns:wp="urn:wordpad2:calc" v="${escapeXmlAttr(value)}"/></a:ext>`
  const list = `<a:extLst>${ext}</a:extLst>`
  const open = /<a:tcPr(?:\s[^>]*?)?(\/?)>/.exec(xml)
  if (!open) return xml.replace(/<\/a:tc>$/, () => `<a:tcPr>${list}</a:tcPr></a:tc>`)
  const openEnd = open.index + open[0].length
  if (open[1]) return `${xml.slice(0, openEnd - 2)}>${list}</a:tcPr>${xml.slice(openEnd)}`
  const close = xml.indexOf('</a:tcPr>', openEnd)
  // tcPr's own extLst is its last child; one further in belongs to a fill
  const own = /<\/a:extLst>\s*$/.exec(xml.slice(openEnd, close))
  return own
    ? xml.slice(0, openEnd + own.index) + ext + xml.slice(openEnd + own.index)
    : xml.slice(0, close) + list + xml.slice(close)
}
