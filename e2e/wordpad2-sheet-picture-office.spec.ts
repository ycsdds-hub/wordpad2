// wordpad2 fork: a spreadsheet in a Word document and on a slide as a picture, in the built app: put
// in, saved, opened again from the file by a double click, changed, and taken back with one undo.
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import JSZip from 'jszip'
import { buildDocx } from '../packages/docx-engine/tests/helpers/build-docx'
import { workbookOf } from '../packages/electron-utils/src/sheet-picture'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'
import { closed, sheetWindow, start, type } from './sheet-window'

test.use({ actionTimeout: 15_000 })

const button = (page: Page) => page.getByRole('button', { name: '스프레드시트 넣기', exact: true })
const insertTab = (page: Page) => page.getByRole('button', { name: '삽입', exact: true }).click()

/** the first sheet of every workbook the file's pictures carry */
const sheets = async (file: string) => {
  const zip = await JSZip.loadAsync(await readFile(file))
  const found: string[] = []
  for (const part of zip.file(/media\/.*\.png$/)) {
    const book = workbookOf(await part.async('uint8array'))
    if (book)
      found.push(
        await (await JSZip.loadAsync(book)).file('xl/worksheets/sheet1.xml')!.async('string'),
      )
  }
  return found
}
const FIRST = /<v>1000<.*SUM\(A2:A3\)/
const SECOND = /<v>4000<.*SUM\(A2:A3\)/
const extent = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<${tag} cx="(\\d+)" cy="(\\d+)"`, 'g'))].map((m) => [+m[1]!, +m[2]!])

test('Word: a spreadsheet stands as its picture and opens again', async () => {
  test.setTimeout(240_000)
  const dir = await mkdtemp(join(tmpdir(), 'wp2-sheet-word-'))
  const file = process.env.WORDPAD2_SHEET_DOCX ?? join(dir, 'a.docx')
  const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`
  const table = `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${p('칸')}</w:tc></w:tr></w:tbl>`
  await writeFile(file, await buildDocx({ bodyXml: p('예산') + table + p('끝 문단') }))
  const launch = () =>
    launchShell({ onboardingSeen: true, lang: 'ko', videoDir: 'wp2-sheet-word', openFile: file })
  const xml = async () =>
    (await JSZip.loadAsync(await readFile(file))).file('word/document.xml')!.async('string')
  const pictures = (page: Page) => page.locator('.doc-page img.doc-protected-img')

  let launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://docs/')
    await page.locator('.doc-page').getByText('예산').click()
    await page.keyboard.press('End')
    await insertTab(page)
    await button(page).click()
    let { sheet, put } = await sheetWindow(launched.app)
    await start(sheet)
    await type(sheet, ['Won', '1000', '2500', '=SUM(A2:A3)'])
    await put.click()
    await closed(sheet)
    await expect(pictures(page)).toHaveCount(1)
    await expect(page.getByText('시트 그림을 넣었습니다')).toBeVisible()
    // a table cell takes no picture: it goes below the table
    await page.locator('.doc-page .doc-table td').getByText('칸').click()
    await button(page).click()
    ;({ sheet, put } = await sheetWindow(launched.app))
    await start(sheet)
    await type(sheet, ['cell', '7'])
    await put.click()
    await closed(sheet)
    await expect(pictures(page)).toHaveCount(2)
    await page.screenshot({ path: screenshotPath('wordpad2-sheet-word') })
    await page.keyboard.press('Control+s')
    await expect.poll(async () => (await sheets(file)).length, { timeout: 20_000 }).toBe(2)
    expect((await sheets(file)).filter((s) => FIRST.test(s))).toHaveLength(1)
    const saved = await xml()
    expect(saved.indexOf('<w:drawing', saved.indexOf('</w:tbl>'))).toBeGreaterThan(0)
  } finally {
    await closeAndSaveVideo(launched, 'wp2-sheet-word-1')
  }

  const [before] = extent(await xml(), 'wp:extent')
  launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://docs/')
    await pictures(page).first().dblclick()
    const { sheet, put } = await sheetWindow(launched.app)
    await start(sheet)
    await sheet.keyboard.press('ArrowDown')
    await type(sheet, ['4000', '2500', '=SUM(A2:A3)', 'End'])
    await put.click()
    await closed(sheet)
    const height = async () => (await pictures(page).first().boundingBox())!.height
    const changed = await height()
    // one undo takes the picture and its size back
    await page.keyboard.press('Control+z')
    await expect.poll(height).toBeLessThan(changed)
    await page.keyboard.press('Control+y')
    await expect.poll(height).toBe(changed)
    await page.keyboard.press('Control+s')
    await expect
      .poll(async () => (await sheets(file)).some((s) => SECOND.test(s)), { timeout: 20_000 })
      .toBe(true)
    const [after] = extent(await xml(), 'wp:extent')
    expect(after![0]! / before![0]!).toBeCloseTo(1, 1)
    expect(after![1]!).toBeGreaterThan(before![1]!)
    await expect(pictures(page)).toHaveCount(2)
  } finally {
    await closeAndSaveVideo(launched, 'wp2-sheet-word-2')
  }
})

test('PowerPoint: a spreadsheet stands on the slide as its picture and opens again', async () => {
  test.setTimeout(240_000)
  const dir = await mkdtemp(join(tmpdir(), 'wp2-sheet-pptx-'))
  const file = process.env.WORDPAD2_SHEET_PPTX ?? join(dir, 'a.pptx')
  const zip = new JSZip()
  const parts = resolve('e2e/assets/font-manager-rubik')
  for (const entry of await readdir(parts, { recursive: true, withFileTypes: true }))
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name)
      zip.file(relative(parts, path).replaceAll('\\', '/'), await readFile(path))
    }
  await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }))
  const launch = () =>
    launchShell({ onboardingSeen: true, lang: 'ko', videoDir: 'wp2-sheet-pptx', openFile: file })
  const saveButton = (page: Page) => page.locator('.qa-btn').filter({ visible: true }).first()
  const size = async () => {
    const xml = await (
      await JSZip.loadAsync(await readFile(file))
    )
      .file('ppt/slides/slide1.xml')!
      .async('string')
    return extent(xml.slice(xml.indexOf('<p:pic>')), 'a:ext')[0]!
  }

  let launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://slides/')
    await expect(page.locator('.stage-wrap canvas').first()).toBeVisible()
    await insertTab(page)
    await button(page).click()
    const { sheet, put } = await sheetWindow(launched.app)
    await start(sheet)
    await type(sheet, ['Won', '1000', '2500', '=SUM(A2:A3)'])
    await put.click()
    await closed(sheet)
    await expect(page.getByText('시트 그림을 넣었습니다')).toBeVisible()
    await page.screenshot({ path: screenshotPath('wordpad2-sheet-pptx') })
    await saveButton(page).click()
    await expect.poll(async () => (await sheets(file)).join(), { timeout: 20_000 }).toMatch(FIRST)
  } finally {
    await closeAndSaveVideo(launched, 'wp2-sheet-pptx-1')
  }

  const before = await size()
  launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://slides/')
    await expect(page.locator('.stage-wrap canvas').first()).toBeVisible()
    await page.waitForTimeout(1000)
    // the sheet stands in the middle of the slide
    const box = (await page.locator('.stage-zoom-box canvas').first().boundingBox())!
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
    const { sheet, put } = await sheetWindow(launched.app)
    await start(sheet)
    await sheet.keyboard.press('ArrowDown')
    await type(sheet, ['4000', '2500', '=SUM(A2:A3)', 'End'])
    await put.click()
    await closed(sheet)
    await expect(saveButton(page)).toBeEnabled()
    // one undo takes the picture and its size back: the slide is again what the file holds
    await page.keyboard.press('Control+z')
    await expect(saveButton(page)).toBeDisabled()
    await page.keyboard.press('Control+y')
    await saveButton(page).click()
    await expect.poll(async () => (await sheets(file)).join(), { timeout: 20_000 }).toMatch(SECOND)
    const after = await size()
    expect(after[0]! / before[0]!).toBeCloseTo(1, 1)
    expect(after[1]!).toBeGreaterThan(before[1]!)
  } finally {
    await closeAndSaveVideo(launched, 'wp2-sheet-pptx-2')
  }
})
