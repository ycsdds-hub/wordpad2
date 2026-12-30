// wordpad2 fork: typing into an empty table cell of a Word document keeps the text of a shape in
// that table, in the built app. WORDPAD2_SHAPE_DOCX + WORDPAD2_SHAPE_TEXT: try it on a real file.
import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import JSZip from 'jszip'
import { buildDocx } from '../packages/docx-engine/tests/helpers/build-docx'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

const REAL = process.env.WORDPAD2_SHAPE_DOCX
const TEXT = process.env.WORDPAD2_SHAPE_TEXT ?? '도형 글'
const cell = (inner: string) =>
  `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${inner}</w:tc>`
const SHAPE =
  '<w:pict><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" style="width:80pt;height:30pt">' +
  `<v:textbox><w:txbxContent><w:p><w:r><w:t>${TEXT}</w:t></w:r></w:p></w:txbxContent></v:textbox>` +
  '</v:roundrect></w:pict>'
const TABLE =
  '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>' +
  '<w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid>' +
  `<w:tr>${cell(`<w:p><w:r><w:t>옆 글</w:t></w:r><w:r>${SHAPE}</w:r></w:p>`)}${cell('<w:p/>')}</w:tr></w:tbl>`

test('the text of a shape in a table is still there after an edited save', async () => {
  test.setTimeout(120_000)
  const file = join(await mkdtemp(join(tmpdir(), 'wordpad2-cell-shape-')), 'shape.docx')
  if (REAL) await copyFile(REAL, file)
  else await writeFile(file, await buildDocx({ bodyXml: TABLE + '<w:p/>' }))
  const read = async () => {
    const zip = await JSZip.loadAsync(await readFile(file))
    return zip.file('word/document.xml')!.async('string')
  }
  const count = (xml: string) => xml.split(TEXT).length - 1
  const before = count(await read())
  expect(before).toBeGreaterThan(0)
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    videoDir: 'wordpad2-cell-shape',
    openFile: file,
  })
  try {
    const page = await waitForPageWithUrl(launched.app, '://docs/')
    // a real mail has only nested tables on show: a click there puts the caret in the outer cell
    const spot = REAL
      ? page.locator('.ProseMirror .doc-nested-table td').filter({ hasText: /\S/ }).last()
      : page.locator('.ProseMirror .doc-table td > p').filter({ hasNotText: /\S/ }).last()
    await spot.click()
    await page.keyboard.type('고침')
    await page.screenshot({ path: screenshotPath('wordpad2-cell-shape') })
    await page.keyboard.press('Control+s')
    await expect.poll(read, { timeout: 20_000 }).toContain('고침')
    expect(count(await read())).toBe(before)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-cell-shape')
  }
})

test('the text of a shape stays when its cell is merged into the one before', async () => {
  test.skip(!!REAL)
  test.setTimeout(120_000)
  const file = join(await mkdtemp(join(tmpdir(), 'wordpad2-merge-shape-')), 'merge.docx')
  const p = (text: string, more = '') => `<w:p><w:r><w:t>${text}</w:t></w:r>${more}</w:p>`
  const cells = cell(p('앞 칸')) + cell(p('뒤 칸', `<w:r>${SHAPE}</w:r>`))
  const table = TABLE.replace(/<w:tr>.*<\/w:tr>/s, `<w:tr>${cells}</w:tr>`)
  await writeFile(file, await buildDocx({ bodyXml: table + '<w:p/>' }))
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    videoDir: 'wordpad2-merge-shape',
    openFile: file,
  })
  try {
    const page = await waitForPageWithUrl(launched.app, '://docs/')
    const td = page.locator('.ProseMirror .doc-table td')
    // one quick drag ending on the shape, then the right-click menu over the first cell
    const [from, to] = [(await td.nth(0).boundingBox())!, (await td.nth(1).boundingBox())!]
    await page.mouse.move(from.x + 15, from.y + 9)
    await page.mouse.down()
    await page.mouse.move(to.x + 20, to.y + to.height / 2, { steps: 3 })
    await page.mouse.up()
    await expect(page.locator('.selectedCell')).toHaveCount(2)
    await td.getByText('앞 칸').click({ button: 'right' })
    await expect(page.locator('.selectedCell')).toHaveCount(2)
    await page.locator('.ctx-item').filter({ hasText: '셀 병합' }).click()
    await expect(td).toHaveCount(1)
    await page.screenshot({ path: screenshotPath('wordpad2-merge-shape') })
    await page.keyboard.press('Control+s')
    const read = async () => {
      const zip = await JSZip.loadAsync(await readFile(file))
      return zip.file('word/document.xml')!.async('string')
    }
    await expect.poll(async () => (await read()).split('<w:tc>').length - 1).toBe(1)
    expect(await read()).toContain(TEXT)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-merge-shape')
  }
})

test('a shape goes with its cell through cut and paste', async () => {
  test.skip(!!REAL)
  test.setTimeout(120_000)
  const file = join(await mkdtemp(join(tmpdir(), 'wordpad2-cut-shape-')), 'cut.docx')
  const p = (text: string, more = '') => `<w:p><w:r><w:t>${text}</w:t></w:r>${more}</w:p>`
  const cells = cell(p('앞 칸')) + cell(p('뒤 칸', `<w:r>${SHAPE}</w:r>`))
  const table = TABLE.replace(/<w:tr>.*<\/w:tr>/s, `<w:tr>${cells}</w:tr>`)
  await writeFile(file, await buildDocx({ bodyXml: table + p('표 아래') }))
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    videoDir: 'wordpad2-cut-shape',
    openFile: file,
  })
  try {
    const page = await waitForPageWithUrl(launched.app, '://docs/')
    const td = page.locator('.ProseMirror .doc-table td')
    const shapes = page.locator('.ProseMirror .doc-cell-boxes')
    await expect(shapes).toHaveCount(1)
    const [from, to] = [(await td.nth(0).boundingBox())!, (await td.nth(1).boundingBox())!]
    await page.mouse.move(from.x + 15, from.y + 9)
    await page.mouse.down()
    await page.mouse.move(to.x + 20, to.y + 9, { steps: 5 })
    await page.mouse.up()
    await expect(page.locator('.selectedCell')).toHaveCount(2)
    await page.keyboard.press('Control+x')
    await expect(shapes).toHaveCount(0)
    await page.getByText('표 아래').click()
    await page.waitForTimeout(300) // the editor takes the new caret a moment after the click
    await page.keyboard.press('Control+v')
    await expect(shapes).toHaveCount(1)
    await page.screenshot({ path: screenshotPath('wordpad2-cut-shape') })
    await page.keyboard.press('Control+s')
    const read = async () => {
      const zip = await JSZip.loadAsync(await readFile(file))
      return zip.file('word/document.xml')!.async('string')
    }
    await expect.poll(async () => (await read()).split('<w:tbl>').length - 1).toBe(2)
    const [, cutTable, pasted] = (await read()).split('<w:tbl>')
    expect(cutTable).not.toContain(TEXT)
    expect(pasted).toContain(TEXT)
    expect(pasted).toContain('<v:roundrect')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-cut-shape')
  }
})
