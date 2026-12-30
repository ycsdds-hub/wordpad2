import { describe, expect, it } from 'vitest'
import { OPENABLE_DOC_RE } from '@genoffice/electron-utils/drop-open'
import { convertLegacyFile, legacyEditorFor } from '../src/main/legacy-open'
import { collectLaunchPaths } from '../src/main/launch-paths'
import { MAIL_PICTURES_TEXT } from '../src/main/msg-pictures-text'
import {
  decompressRtf,
  freePictures,
  htmlFromRtf,
  readMail,
  settleRemotePictures,
} from '../src/main/msg-mail'
import { buildMsg, storedRtf } from './fixtures-msg'

const utf8 = (text: string): Uint8Array => Buffer.from(text, 'utf8')

describe('Outlook mails (.msg)', () => {
  it('are taken by a drop, a launch and the Word tab', () => {
    expect(OPENABLE_DOC_RE.test('C:/a/추억.MSG')).toBe(true)
    expect(legacyEditorFor('C:/a/추억.msg')).toBe('docs')
    expect(collectLaunchPaths(['app.exe', 'C:/a/m.msg'], undefined, () => true)).toEqual([
      'C:/a/m.msg',
    ])
  })

  it('shows subject, sender, date, receivers and the files that are not in the text', () => {
    const { html } = readMail(
      buildMsg({
        strings: {
          '0037': '제목 <1>',
          '0C1A': '김철수',
          '5D01': 'kim@example.com',
          '0E04': '이영희',
          '1000': 'a < b\n둘째 줄',
        },
        sent: new Date(2026, 11, 30, 12),
        attachments: [{ name: '보고서.pdf', data: utf8('%PDF') }],
      }),
    )
    expect(html).toContain('제목 &lt;1&gt;</h1>')
    expect(html).toContain('김철수 &lt;kim@example.com&gt;')
    expect(html).toContain('2026')
    expect(html).toContain('이영희')
    expect(html).toContain('보고서.pdf')
    expect(html).toContain('a &lt; b\n둘째 줄')
  })

  it('reads an HTML body in its own codepage and puts attached pictures in place', () => {
    const korean = Uint8Array.from([0xc7, 0xd1, 0xb1, 0xdb]) // 한글 in codepage 949
    const { html } = readMail(
      buildMsg({
        internetCodepage: 949,
        strings: { '0037': 'S' },
        streams: {
          '10130102': Buffer.concat([
            utf8('<html><body class="a>b"><p>'),
            korean,
            utf8('</p><img src="cid:logo%40x">'),
          ]),
        },
        attachments: [
          { name: 'logo.png', mime: 'image/png', id: 'logo@x', data: Uint8Array.from([1, 2, 3]) },
        ],
      }),
    )
    expect(html).toContain('<p>한글</p><img src="data:image/png;base64,AQID">')
    expect(html).toMatch(/<body class="a>b"><h1/)
    expect(html).not.toContain('logo.png')
  })

  it('takes the HTML out of an RTF body', () => {
    const rtf =
      '{\\rtf1\\ansi\\ansicpg1252\\fromhtml1 \\deff0{\\fonttbl{\\f0\\fswiss Arial;}' +
      '{\\f1\\fmodern\\fcharset129 Gulim;}}\r\n{\\*\\htmltag64 <p title="\\\'e9">}' +
      "\\htmlrtf {\\f1 \\htmlrtf0 \\'c7\\'d1\\u44544 ?\\{x\\}\\htmlrtf }\\htmlrtf0 " +
      '{\\*\\mhtmltag64 <p>}\\u-10179 ?\\u-8704 ?{\\*\\htmltag72 </p>}}'
    expect(htmlFromRtf(rtf)).toBe('<p title="é">한글{x}😀</p>')
    expect(readMail(buildMsg({ streams: { '10090102': storedRtf(rtf) } })).html).toContain(
      '한글{x}😀',
    )
    expect(htmlFromRtf('{\\rtf1\\ansi plain}')).toBeNull()
  })

  it('unpacks compressed RTF', () => {
    // the first example of [MS-OXRTFCP] 3.1
    const hex =
      '2d0000002b0000004c5a4675f1c5c7a703000a00726370673132354232' +
      '0af32068656c090020627705b06c647d0a800fa0'
    expect(decompressRtf(Buffer.from(hex, 'hex'))).toBe(
      '{\\rtf1\\ansi\\ansicpg1252\\pard hello world}\r\n',
    )
  })

  it('fetches nothing by itself: names stay for internet pictures, tracking dots go', () => {
    const body =
      '<p>a</p><img alt="사진.jpg" width="90" src="https://e.com/1?a=1&amp;b=2">' +
      '<img src="http://t.com/o.gif" width="1" height="1"><img src="data:image/png;base64,AQID">'
    const mail = readMail(buildMsg({ streams: { '10130102': utf8(body) } }))
    expect(mail.remotePictures).toEqual(['https://e.com/1?a=1&b=2'])
    const without = settleRemotePictures(mail.html, new Map())
    expect(without).toContain('<p>a</p>[사진.jpg]<img src="data:')
    expect(without).not.toMatch(/https?:/)
    const withPicture = settleRemotePictures(
      mail.html,
      new Map([['https://e.com/1?a=1&b=2', 'data:image/png;base64,BB']]),
    )
    expect(withPicture).toContain('width="90" src="data:image/png;base64,BB"')
  })

  it('takes a table with pictures apart and leaves a table of text', () => {
    const text = '<table><tbody><tr><td>글</td></tr></tbody></table>'
    const html = freePictures(
      '<body><table width="50"><colgroup><col></colgroup><tr><td align="center" style="width:9px;color:red">' +
        `<a href="u"><img src="data:x"></a></td><td>${text}</td></tr></table>${text}</body>`,
    )
    expect(html).toContain('<div style="text-align:center;color:red"><img src="data:x"></div>')
    expect(html.split(text).length - 1).toBe(2)
    expect(html).not.toContain('<col')
  })

  it('keeps flat backgrounds and hidden cells of a table it takes apart, and drops srcset', () => {
    const html = freePictures(
      '<table bgcolor="#000"><tr><td style="color:#fff;background:#111">글</td><td style="display:none">숨김</td>' +
        '<td style="background:url(a;b)"><img src="data:x" srcset="https://e.com/2 2x"></td></tr></table>',
    )
    expect(html).toContain('<div style="background-color:#000">')
    expect(html).toContain('<div style="color:#fff;background:#111">글</div>')
    expect(html).toContain('<div style="display:none">숨김</div>')
    expect(html).toContain('<div><img src="data:x"></div>')
  })

  it('falls back to the plain text when the formatted body is damaged', () => {
    const damaged = Buffer.alloc(40, 7)
    const mail = readMail(
      buildMsg({ strings: { '1000': '읽을 수 있는 글' }, streams: { '10090102': damaged } }),
    )
    expect(mail.html).toContain('읽을 수 있는 글')
  })

  it('leaves the words of a button as a plain link', () => {
    const html = freePictures(
      '<table><tr><td bgcolor="#06c" style="background-color:#06c;color:#fff;text-align:center">' +
        '<a href="u" style="padding:8px;color:#fff"><span style="color:#fff">확인</span></a></td></tr></table>',
    )
    expect(html).toContain('<a href="u" style=""><span style="">확인</span></a>')
    expect(html).not.toMatch(/#fff|#06c|<td/)
  })

  it('refuses a file that is no mail', async () => {
    expect(() => readMail(utf8('MessageId=1'))).toThrow()
    await expect(
      convertLegacyFile('C:/a/x.msg', async () => utf8('MessageId=1')),
    ).resolves.toMatchObject({ ok: false, reason: 'failed', from: 'msg', to: 'docx' })
  })

  it('asks in every language with the count', () => {
    for (const text of Object.values(MAIL_PICTURES_TEXT)) expect(text.detail).toContain('{n}')
  })
})
