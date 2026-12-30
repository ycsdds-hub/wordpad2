/**
 * wordpad2 fork: reads an Outlook mail (.msg) into one HTML page, so the page can
 * become a Word copy (`msg-to-docx.ts`). The file is an OLE2 container ([MS-OXMSG])
 * whose streams are named after the mail's properties. Nothing here touches the
 * network or the file on disk.
 */
import { parse, serialize, type DefaultTreeAdapterMap } from 'parse5'
import { openOle2Container } from '../../../../packages/compound-file/src'

const LIMITS = { maxBytes: 256 * 1024 * 1024, maxStreamBytes: 128 * 1024 * 1024 }
const MAX_HTML_CHARS = 64 * 1024 * 1024

export interface MailPage {
  html: string
  /** addresses of the pictures kept on the internet, tracking dots left out */
  remotePictures: string[]
}

const CODEPAGE_LABELS: Record<number, string> = {
  874: 'windows-874',
  932: 'shift_jis',
  936: 'gbk',
  949: 'euc-kr',
  950: 'big5',
  1200: 'utf-16le',
  20866: 'koi8-r',
  21866: 'koi8-u',
  50220: 'iso-2022-jp',
  50221: 'iso-2022-jp',
  50222: 'iso-2022-jp',
  51932: 'euc-jp',
  51949: 'euc-kr',
  54936: 'gb18030',
  65001: 'utf-8',
}

/** RTF font charsets whose text is in another codepage than the document's */
const CHARSET_CODEPAGES: Record<number, number> = {
  0: 1252,
  128: 932,
  129: 949,
  134: 936,
  136: 950,
  161: 1253,
  162: 1254,
  163: 1258,
  177: 1255,
  178: 1256,
  186: 1257,
  204: 1251,
  222: 874,
  238: 1250,
}

function decode(bytes: Uint8Array, codepage: number): string {
  let label = CODEPAGE_LABELS[codepage] ?? 'windows-1252'
  if (codepage >= 1250 && codepage <= 1258) label = `windows-${codepage}`
  else if (codepage > 28591 && codepage <= 28605) label = `iso-8859-${codepage - 28590}`
  return new TextDecoder(label).decode(bytes)
}

const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string,
  )

/** The dictionary every compressed RTF starts from ([MS-OXRTFCP] 2.1.2.1). */
const RTF_DICTIONARY =
  '{\\rtf1\\ansi\\mac\\deff0\\deftab720{\\fonttbl;}{\\f0\\fnil \\froman \\fswiss \\fmodern ' +
  '\\fscript \\fdecor MS Sans SerifSymbolArialTimes New RomanCourier{\\colortbl\\red0\\green0' +
  '\\blue0\r\n\\par \\pard\\plain\\f0\\fs20\\b\\i\\u\\tab\\tx'

/** Unpack a PidTagRtfCompressed stream into RTF, one character per byte; null for a damaged one. */
export function decompressRtf(data: Uint8Array): string | null {
  if (data.length < 16) return null
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const rawSize = view.getUint32(4, true)
  const magic = view.getUint32(8, true)
  if (magic === 0x414c454d) return latin1(data.subarray(16, 16 + rawSize))
  if (magic !== 0x75465a4c) return null
  const dictionary = new Uint8Array(4096)
  let write = RTF_DICTIONARY.length
  for (let i = 0; i < write; i++) dictionary[i] = RTF_DICTIONARY.charCodeAt(i)
  // a two-byte reference yields at most 17 bytes, so a false rawSize cannot ask for more
  const out = new Uint8Array(Math.min(rawSize, (data.length - 16) * 9))
  let length = 0
  const put = (byte: number): void => {
    if (length < out.length) out[length++] = byte
    dictionary[write] = byte
    write = (write + 1) % 4096
  }
  let at = 16
  while (at < data.length && length < out.length) {
    const control = data[at++]
    for (let bit = 0; bit < 8 && at < data.length; bit++) {
      if (!((control >> bit) & 1)) {
        put(data[at++])
        continue
      }
      if (at + 1 >= data.length) return latin1(out.subarray(0, length))
      const reference = (data[at] << 8) | data[at + 1]
      at += 2
      const offset = reference >> 4
      if (offset === write) return latin1(out.subarray(0, length))
      for (let i = 0; i < (reference & 15) + 2; i++) put(dictionary[(offset + i) % 4096])
    }
  }
  return latin1(out.subarray(0, length))
}

function latin1(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1')
}

const RTF_TOKEN = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi
const RTF_CHARACTERS: Record<string, string> = {
  par: '\r\n',
  line: '\r\n',
  tab: '\t',
  lquote: '\u2018',
  rquote: '\u2019',
  ldblquote: '\u201c',
  rdblquote: '\u201d',
  bullet: '\u2022',
  endash: '\u2013',
  emdash: '\u2014',
}
const RTF_SKIPPED = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'pntext'])

interface RtfState {
  /** inside a destination whose text is not the mail's */
  skipped: boolean
  /** between \htmlrtf and \htmlrtf0: RTF-only text the HTML has in its own way */
  rtfOnly: boolean
  /** inside {\*\htmltag}: bytes are in the document's codepage whatever the font */
  tag: boolean
  codepage: number
  /** characters that follow a \u for readers without Unicode */
  unicodeSkip: number
}

/** The HTML that Outlook wrapped in RTF ([MS-OXRTFEX]), or null when the RTF holds none. */
export function htmlFromRtf(rtf: string): string | null {
  if (!/\\fromhtml1?\b/.test(rtf.slice(0, 1024))) return null
  const documentCodepage = Number(/\\ansicpg(\d+)/.exec(rtf)?.[1] ?? 1252)
  const fontCodepages = new Map<number, number>()
  for (const [, font, words] of rtf.matchAll(/\\f(\d+)((?:\\[a-z]+-?\d*)*)/g)) {
    const charset = /\\fcharset(\d+)/.exec(words)?.[1]
    if (charset)
      fontCodepages.set(Number(font), CHARSET_CODEPAGES[Number(charset)] ?? documentCodepage)
  }

  const out: string[] = []
  let bytes: number[] = []
  let bytesCodepage = documentCodepage
  const flush = (): void => {
    if (bytes.length) out.push(decode(Uint8Array.from(bytes), bytesCodepage))
    bytes = []
  }
  let state: RtfState = {
    skipped: false,
    rtfOnly: false,
    tag: false,
    codepage: documentCodepage,
    unicodeSkip: 1,
  }
  const stack: RtfState[] = []
  let toSkip = 0
  const shown = (): boolean => !state.skipped && !state.rtfOnly
  const putText = (text: string): void => {
    if (!shown()) return
    flush()
    out.push(text)
  }
  const putBytes = (values: number[]): void => {
    if (!shown()) return
    const codepage = state.tag ? documentCodepage : state.codepage
    if (codepage !== bytesCodepage) flush()
    bytesCodepage = codepage
    for (const value of values) bytes.push(value)
  }

  for (const [, word, number, hex, symbol, brace, text] of rtf.matchAll(RTF_TOKEN)) {
    if (brace) {
      toSkip = 0
      if (brace === '{') stack.push({ ...state })
      else state = stack.pop() ?? state
    } else if (word) {
      const value = number === undefined ? undefined : Number(number)
      if (word === 'htmltag') Object.assign(state, { skipped: false, tag: true })
      else if (word === 'htmlrtf') state.rtfOnly = value !== 0
      else if (word === 'uc') state.unicodeSkip = value ?? 1
      else if (word === 'u' && value !== undefined) {
        putText(String.fromCharCode(value & 0xffff))
        toSkip = state.unicodeSkip
      } else if (word === 'f' && value !== undefined)
        state.codepage = fontCodepages.get(value) ?? documentCodepage
      else if (RTF_SKIPPED.has(word)) state.skipped = true
      else if (RTF_CHARACTERS[word]) putText(RTF_CHARACTERS[word])
    } else if (symbol === '*') {
      state.skipped = true
    } else if (hex) {
      if (toSkip > 0) toSkip--
      else putBytes([parseInt(hex, 16)])
    } else if (symbol) {
      if (toSkip > 0) toSkip--
      else if (symbol === '~') putText('&nbsp;')
      else if (symbol === '_') putText('\u2011')
      else if (/[\\{}]/.test(symbol)) putBytes([symbol.charCodeAt(0)])
    } else if (text) {
      const kept = text.slice(toSkip)
      toSkip = Math.max(0, toSkip - text.length)
      putBytes(Array.from(kept, (c) => c.charCodeAt(0)))
    }
  }
  flush()
  return out.join('')
}

const PICTURE_TAG = /<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi

function attribute(tag: string, name: string): string {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return m?.[1] ?? m?.[2] ?? m?.[3] ?? ''
}

/** the address a picture is fetched from, or '' for one that is already in the page */
function remoteAddress(tag: string): string {
  const src = attribute(tag, 'src').trim().replace(/&amp;/gi, '&')
  if (src.startsWith('//')) return `https:${src}`
  return /^https?:\/\//i.test(src) ? src : ''
}
/** a picture of one pixel only tells the sender that the mail was opened */
const isTrackingDot = (tag: string): boolean =>
  /^[01](?:px)?$/i.test(attribute(tag, 'width')) || /^[01](?:px)?$/i.test(attribute(tag, 'height'))

/** Put the fetched pictures (address -> data: URL) in; any other remote one leaves its name. */
export function settleRemotePictures(html: string, fetched: ReadonlyMap<string, string>): string {
  return html.replace(PICTURE_TAG, (tag) => {
    const address = remoteAddress(tag)
    if (!address) return tag
    if (isTrackingDot(tag)) return ''
    const data = fetched.get(address)
    if (data) return tag.replace(/(\ssrc\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s>]+)/i, `$1"${data}"`)
    const alt = attribute(tag, 'alt').trim()
    // the attribute is already escaped, except for what a quote let through
    return alt ? `[${alt.replace(/</g, '&lt;')}]` : ''
  })
}

type Element = DefaultTreeAdapterMap['element']
type ParentNode = DefaultTreeAdapterMap['parentNode']

const isElement = (node: DefaultTreeAdapterMap['node']): node is Element => 'tagName' in node
const hasPicture = (node: ParentNode): boolean =>
  node.childNodes.some((c) => isElement(c) && (c.tagName === 'img' || hasPicture(c)))
const TABLE_PARTS = new Set(['table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th'])
/** the paint of a button; html2docx would take a picture of it instead of its words */
const BUTTON_PAINT =
  /^\s*(?:background|border|box-shadow|padding|color|-webkit-text-fill-color|display\s*:\s*inline-)/i
const MAX_BUTTON_CHARS = 40
/** the rules of a style attribute; a `;` inside url(...) does not end one */
const styleRules = (style: string): string[] => style.split(/;(?![^(]*\))/)
/** a flat background stays, or light text on it could not be read; so does what hides text */
const KEPT_STYLE =
  /^\s*(?:(?:color|background(?:-color)?|font[\w-]*|text-align|line-height)\s*:(?!.*(?:url|gradient)\()|display\s*:\s*none)/i

const attributeOf = (element: Element, name: string): string =>
  element.attrs.find((a) => a.name === name)?.value ?? ''
const textOf = (node: ParentNode): string =>
  node.childNodes.map((c) => (isElement(c) ? textOf(c) : 'value' in c ? c.value : '')).join('')
const count = (node: ParentNode, tag: string): number =>
  node.childNodes.reduce(
    (sum, c) => sum + (isElement(c) ? Number(c.tagName === tag) + count(c, tag) : 0),
    0,
  )
/** a painted link, or a table of one cell around a link, with a few words in it */
const isButton = (element: Element): boolean =>
  ((element.tagName === 'a' && /background/i.test(attributeOf(element, 'style'))) ||
    (element.tagName === 'table' && count(element, 'td') === 1 && count(element, 'a') === 1)) &&
  textOf(element).trim().length <= MAX_BUTTON_CHARS

function undress(element: Element): void {
  element.attrs = element.attrs.filter((a) => a.name !== 'bgcolor')
  const style = element.attrs.find((a) => a.name === 'style')
  if (style)
    style.value = styleRules(style.value)
      .filter((rule) => !BUTTON_PAINT.test(rule))
      .join(';')
  for (const child of element.childNodes) if (isElement(child)) undress(child)
}

/**
 * html2docx leaves out a picture that sits in a table cell or in a link, and mails are laid
 * out with tables. So a table that holds a picture becomes plain blocks, one cell under the
 * other, and a linked picture loses its link; a table of text stays a table.
 */
export function freePictures(html: string): string {
  const page = parse(html)
  const toBlock = (element: Element): void => {
    const align = /^(?:left|center|right)$/i.exec(attributeOf(element, 'align'))?.[0]
    const background = /^#?\w+$/.exec(attributeOf(element, 'bgcolor'))?.[0]
    const style = [
      align && element.tagName !== 'table' ? `text-align:${align}` : '',
      background ? `background-color:${background}` : '',
      ...styleRules(attributeOf(element, 'style')).filter((rule) => KEPT_STYLE.test(rule)),
    ].filter(Boolean)
    element.attrs = style.length ? [{ name: 'style', value: style.join(';') }] : []
    element.tagName = element.nodeName = 'div'
  }
  /** `inTable`: the parts met now belong to a table that is being taken apart */
  const walk = (node: ParentNode, inTable: boolean): void => {
    node.childNodes = node.childNodes.flatMap((child) => {
      if (!isElement(child)) return [child]
      if (inTable && child.tagName === 'colgroup') return []
      return child.tagName === 'a' && hasPicture(child) ? child.childNodes : [child]
    })
    for (const child of node.childNodes) {
      if (!isElement(child)) continue
      // the page would take a blocked address from it instead of the fetched picture
      if (child.tagName === 'img') child.attrs = child.attrs.filter((a) => a.name !== 'srcset')
      const button = isButton(child)
      if (button) undress(child)
      const flatten = child.tagName === 'table' ? button || hasPicture(child) : inTable
      if (flatten && TABLE_PARTS.has(child.tagName)) toBlock(child)
      walk(child, flatten)
    }
  }
  walk(page, false)
  return serialize(page)
}

/** Read the mail. Throws for a file that is not an Outlook mail. */
export function readMail(bytes: Uint8Array): MailPage {
  const opened = openOle2Container(bytes, LIMITS)
  if (!opened.ok) throw new Error(opened.detail)
  const { container } = opened
  const fixed = container.stream('__properties_version1.0')
  if (!fixed) throw new Error('the OLE2 container is not an Outlook mail')

  /** a fixed-size property of the mail: 16-byte entries after a 32-byte header */
  const fixedValue = (id: number): DataView | null => {
    const view = new DataView(fixed.buffer, fixed.byteOffset, fixed.byteLength)
    for (let at = 32; at + 16 <= view.byteLength; at += 16)
      if (view.getUint16(at + 2, true) === id)
        return new DataView(fixed.buffer, fixed.byteOffset + at + 8, 8)
    return null
  }
  const ansiCodepage = fixedValue(0x3ffd)?.getUint32(0, true) ?? 1252
  const htmlCodepage = fixedValue(0x3fde)?.getUint32(0, true) ?? ansiCodepage
  const text = (id: string, folder = ''): string => {
    const wide = container.stream(`${folder}__substg1.0_${id}001F`)
    const narrow = container.stream(`${folder}__substg1.0_${id}001E`)
    const value = wide ? decode(wide, 1200) : narrow ? decode(narrow, ansiCodepage) : ''
    return value.replace(/\0+$/, '')
  }

  const htmlBytes = container.stream('__substg1.0_10130102')
  const rtfBytes = container.stream('__substg1.0_10090102')
  // shortcut: a mail written as RTF (not HTML) keeps its text only, add an RTF reader if asked
  let html =
    (htmlBytes ? decode(htmlBytes, htmlCodepage) : text('1013')) ||
    (rtfBytes ? htmlFromRtf(decompressRtf(rtfBytes) ?? '') : '') ||
    `<div style="white-space:pre-wrap">${escapeHtml(text('1000'))}</div>`
  if (html.length > MAX_HTML_CHARS) throw new Error('the mail body is too large')

  const folders = new Set(
    container
      .streams()
      .map((name) => /^__attach_version1\.0_#[0-9A-F]{8}\//i.exec(name)?.[0])
      .filter((folder): folder is string => !!folder),
  )
  const otherFiles: string[] = []
  for (const folder of folders) {
    const name = text('3707', folder) || text('3704', folder) || text('3001', folder)
    const data = container.stream(`${folder}__substg1.0_37010102`)
    const id = text('3712', folder).replace(/^<|>$/g, '')
    const extension = /\.(png|jpe?g|gif|bmp|webp)$/i.exec(name)?.[1].toLowerCase()
    const type =
      /^image\/[\w.+-]+$/i.exec(text('370E', folder))?.[0] ??
      (extension && `image/${extension === 'jpg' ? 'jpeg' : extension}`)
    let used = false
    if (data && id && type) {
      const url = `data:${type};base64,${Buffer.from(data).toString('base64')}`
      html = html.replace(/\bcid:([^"'\s>)]+)/gi, (whole, ref: string) => {
        if (ref !== id && ref.replace(/%40/g, '@') !== id) return whole
        used = true
        return url
      })
    }
    if (!used && name) otherFiles.push(name)
  }

  const time = fixedValue(0x0039) ?? fixedValue(0x0e06)
  // FILETIME: 100 ns steps since 1601
  const sent = time ? new Date(Number(time.getBigUint64(0, true) / 10000n) - 11644473600000) : null
  const address = text('5D01') || text('0C1F')
  const sender = [text('0C1A') || text('0042'), address.includes('@') ? `<${address}>` : '']
    .filter(Boolean)
    .join(' ')
  const lines = [
    [sender, sent?.toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })]
      .filter(Boolean)
      .join(' \u00b7 '),
    text('0E04') && `\u2192 ${text('0E04')}`,
    otherFiles.length ? `\u{1F4CE} ${otherFiles.join(', ')}` : '',
  ].filter(Boolean)
  const subject = text('0037')
  const head =
    (subject ? `<h1 style="font-size:16pt">${escapeHtml(subject)}</h1>` : '') +
    lines.map((line) => `<p style="font-size:9pt">${escapeHtml(line)}</p>`).join('')
  const body = /<body\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(html)
  const at = body ? body.index + body[0].length : 0
  html = html.slice(0, at) + head + html.slice(at)

  return {
    html,
    remotePictures: [
      ...new Set(
        (html.match(PICTURE_TAG) ?? [])
          .filter((tag) => !isTrackingDot(tag))
          .map(remoteAddress)
          .filter(Boolean),
      ),
    ],
  }
}
