// wordpad2 fork: pictures in table cells and links reach the document
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import JSZip from 'jszip'
import { afterAll, beforeAll, test } from 'vitest'
import type { Browser } from 'playwright-core'

import { convertHtmlToDocx } from '../src'
import { launchChrome, PlaywrightDriver } from '../src/drivers/playwright'

let browser: Browser
beforeAll(async () => {
  browser = await launchChrome()
})
afterAll(async () => {
  await browser?.close()
})

const picture = (width: number, height: number) =>
  `<img width="${width}" height="${height}" src="data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="teal"/></svg>`,
  )}">`

/** what the document shows, in order: its texts, and [w] for a picture w px wide (a page is drawn at 96%) */
async function shown(body: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'html2docx-pictures-'))
  const input = path.join(dir, 'page.html')
  await fs.writeFile(input, `<!doctype html><html><body>${body}</body></html>`)
  const driver = await PlaywrightDriver.create(browser, {
    width: 794,
    height: 1123,
    deviceScaleFactor: 2,
  })
  try {
    const { docx } = await convertHtmlToDocx({ url: pathToFileURL(input).href }, driver)
    const xml = await (await JSZip.loadAsync(docx)).file('word/document.xml')!.async('string')
    return [...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)|<wp:extent cx="(\d+)"/g)]
      .map((m) => (m[2] ? `[${Math.round(Number(m[2]) / 9525)}]` : m[1]!.trim()))
      .filter(Boolean)
      .join(' ')
  } finally {
    await driver.close()
    await fs.rm(dir, { recursive: true, force: true })
  }
}

const big = picture(200, 100)
const icon = picture(16, 16)
const cases: Array<[name: string, html: string, expected: string]> = [
  ['alone in a cell', `<table><tr><td>${big}</td><td>B</td></tr></table>`, '[192] B'],
  ['beside text in a cell', `<table><tr><td>A ${big} C</td><td>B</td></tr></table>`, 'A [192] C B'],
  [
    'in a link in a cell',
    `<table><tr><td><a href="https://example.com">${big}</a></td><td>B</td></tr></table>`,
    '[192] B',
  ],
  ['in a link', `<a href="https://example.com">${big}</a><p>after</p>`, '[192] after'],
  [
    'in a link inside a sentence',
    `<p>before <a href="https://example.com">see ${big} this</a> after</p>`,
    'before see [192] this after',
  ],
  ['in a span', `<p>x <span>${big}</span></p>`, 'x [192]'],
  ['small, in the line of its text', `<table><tr><td>A ${icon} C</td></tr></table>`, 'A [16] C'],
  ['in a list', `<ul><li>L ${big}</li><li>M ${icon} N</li></ul>`, 'L [192] M [16] N'],
  ['alone in a list line', `<ol><li>${big}</li><li>M</li></ol>`, '[192] M'],
  [
    'in blocks, a link and a deeper list',
    `<ul><li><p>L</p><p>${big}</p></li><li><a href="#x">${big}</a> N<ol><li>D ${big}</li></ol></li></ul>`,
    'L [192] [192] N D [192]',
  ],
  [
    'in a list without marks',
    `<ul style="list-style:none"><li>L ${big}</li><li><p>M</p><p>${big}</p></li></ul>`,
    'L [192] M [192]',
  ],
  ['in a list in a cell', `<table><tr><td><ul><li>L ${big}</li></ul></td></tr></table>`, 'L [192]'],
  ['in a list that starts at 5', `<ol start="5"><li>L ${big}</li></ol>`, '5. L [192]'],
  [
    'wider than its list line, made to fit',
    `<ul style="width:300px;padding:0"><li>${picture(600, 100)}</li></ul>`,
    '[288]',
  ],
]
for (const [name, html, expected] of cases)
  test(`keeps a picture ${name}`, async () => assert.equal(await shown(html), expected))
