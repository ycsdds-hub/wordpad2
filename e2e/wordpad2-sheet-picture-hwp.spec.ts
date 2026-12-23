// wordpad2 fork: a spreadsheet in a Hangul document as a picture, in the built app: the sheets editor
// opens in a window, the document gets a picture of the sheet that carries the workbook, and a double
// click opens that workbook again. The file is read back with the engine.
import { execFile } from 'node:child_process'
import { copyFile, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { test, expect, type ElectronApplication, type Page } from '@playwright/test'
import JSZip from 'jszip'
import { blankXlsxBuffer } from '../packages/xlsx-gateway/src/gateway/csv-import'
import { workbookOf } from '../packages/electron-utils/src/sheet-picture'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl } from './helpers'

test.use({ actionTimeout: 15_000 })

const save = (page: Page) =>
  page
    .frames()
    .find((frame) => frame.url().includes('/studio/'))!
    .evaluate(() => {
      const { rhwpStudio } = window as unknown as {
        rhwpStudio: { automation: { execute(id: string): void } }
      }
      rhwpStudio.automation.execute('ext:ieum-save')
    })

/** the document's pictures as the engine reads the file: size on the page and bytes */
const READ = `
import { readFileSync } from 'node:fs'
const { default: init, HwpDocument } = await import('./vendor/rhwp-core/rhwp.js')
await init({ module_or_path: readFileSync('vendor/rhwp-core/rhwp_bg.wasm') })
const doc = new HwpDocument(readFileSync(process.argv[1]))
const out = []
for (let control = 0; control < 6; control++)
  try {
    const { width, height, treatAsChar } = JSON.parse(doc.getPictureProperties(0, 0, control))
    const png = Buffer.from(doc.getControlImageData(0, 0, '[]', control)).toString('base64')
    out.push({ width, height, treatAsChar, png })
  } catch {}
console.log(JSON.stringify(out))`
type Picture = { width: number; height: number; treatAsChar: boolean; png: string }
const pictures = async (file: string): Promise<Picture[]> => {
  const args = ['--input-type=module', '-e', READ, file]
  const options = { cwd: resolve('.'), maxBuffer: 1 << 26 }
  return JSON.parse((await promisify(execFile)(process.execPath, args, options)).stdout)
}
/** the first sheet of the workbook in the document's only picture */
const sheetXml = async (file: string) => {
  const [picture] = await pictures(file)
  const workbook = picture && workbookOf(Buffer.from(picture.png, 'base64'))
  if (!workbook) return ''
  return (await JSZip.loadAsync(workbook)).file('xl/worksheets/sheet1.xml')!.async('string')
}

const sheetWindow = async (app: ElectronApplication) => {
  const sheet = await waitForPageWithUrl(app, 'sheetPicture=1')
  const put = sheet.getByRole('button', { name: '문서에 넣기' })
  await expect(put).toBeEnabled({ timeout: 60_000 })
  await sheet.waitForTimeout(1500)
  return { sheet, put }
}
const type = async (sheet: Page, cells: string[]) => {
  for (const cell of cells) {
    await sheet.keyboard.type(cell)
    await sheet.keyboard.press('Enter')
    await sheet.waitForTimeout(150)
  }
}
const start = async (sheet: Page) => {
  const grid = (await sheet.locator('#univer-container').boundingBox())!
  await sheet.mouse.click(grid.x + grid.width / 2, grid.y + grid.height / 2)
  await sheet.keyboard.press('Control+Home')
}
const closed = (sheet: Page) =>
  expect
    .poll(
      () =>
        sheet.isClosed() ||
        sheet
          .locator('.workbook-status')
          .innerText()
          .catch(() => true),
      { timeout: 20_000 },
    )
    .toBe(true)

const open = async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'wp2-sheet-hwp-')), 'a.hwp')
  await copyFile(resolve('apps/hwp/src/renderer/assets/blank.hwp'), file)
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    videoDir: 'wordpad2-sheet-hwp',
    openFile: file,
  })
  const page = await waitForPageWithUrl(launched.app, '://hwp/')
  await page.waitForSelector('.hwp-app[data-phase="ready"]', { timeout: 60_000 })
  const studio = page.frameLocator('.hwp-editor-host iframe')
  return { launched, file, page, studio, button: studio.locator('#ieum-sheet-picture') }
}
const closeSheet = (app: ElectronApplication) =>
  app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((window) => window.getParentWindow())!
      .close()
  })

test('Hangul: a spreadsheet stands as its picture and opens again', async () => {
  test.setTimeout(240_000)
  const { launched, file, page, button, studio } = await open()
  try {
    // closed untouched: nothing goes in, nothing is asked
    await button.click()
    let { sheet, put } = await sheetWindow(launched.app)
    await closeSheet(launched.app)
    await closed(sheet)

    await button.click()
    ;({ sheet, put } = await sheetWindow(launched.app))
    await start(sheet)
    await type(sheet, ['Won', '1000', '2500', '=SUM(A2:A3)'])
    await put.click()
    await closed(sheet)
    await expect(page.getByText('시트 그림을 넣었습니다')).toBeVisible()
    await save(page)
    await expect.poll(() => sheetXml(file), { timeout: 20_000 }).toMatch(/<v>1000<.*SUM\(A2:A3\)/)
    const [first] = await pictures(file)
    expect(first!.treatAsChar).toBe(true)
    if (process.env.WORDPAD2_SHEET_OUT)
      await writeFile(process.env.WORDPAD2_SHEET_OUT, Buffer.from(first!.png, 'base64'))

    // the double click opens the same workbook; the taller sheet makes the picture taller
    const canvas = (await studio.locator('#scroll-content canvas').first().boundingBox())!
    await page.mouse.dblclick(canvas.x + canvas.width * 0.18, canvas.y + canvas.height * 0.125)
    ;({ sheet, put } = await sheetWindow(launched.app))
    await start(sheet)
    await sheet.keyboard.press('ArrowDown')
    await type(sheet, ['4000', '2500', '=SUM(A2:A3)', 'End'])
    await put.click()
    await closed(sheet)
    await page.waitForTimeout(500)
    await save(page)
    await expect.poll(() => sheetXml(file), { timeout: 20_000 }).toMatch(/<v>4000<.*SUM\(A2:A3\)/)
    const now = await pictures(file)
    expect(now).toHaveLength(1)
    expect(now[0]!.height).toBeGreaterThan(first!.height)
    expect(now[0]!.width / first!.width).toBeCloseTo(1, 1)

    // one undo takes the change back
    await page.keyboard.press('Control+z')
    await save(page)
    await expect.poll(() => sheetXml(file), { timeout: 20_000 }).toMatch(/<v>1000<.*SUM\(A2:A3\)/)
    // the temporary workbook is no recent file
    const recent = await readFile(join(launched.userDataDir, 'recent.json'), 'utf8')
    expect(recent).toContain('a.hwp')
    expect(recent).not.toContain('wordpad2-sheet-')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-sheet-hwp')
  }
})

test('Hangul: a file opened in the spreadsheet window stays as it is; its chart is in the picture', async () => {
  test.setTimeout(240_000)
  const { launched, file, page, button } = await open()
  const own = join(await mkdtemp(join(tmpdir(), 'wp2-sheet-own-')), 'own.xlsx')
  await writeFile(own, await blankXlsxBuffer())
  const before = await readFile(own)
  try {
    await button.click()
    const { sheet } = await sheetWindow(launched.app)
    await launched.app.evaluate(({ BrowserWindow, dialog, webContents }, path) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as never
      // the question on closing: put it in
      dialog.showMessageBox = (async () => ({ response: 0, checkboxChecked: false })) as never
      const contents = webContents.getAllWebContents()
      contents.find((wc) => wc.getURL().includes('sheetPicture=1'))!.send('menu:action', 'open')
      return BrowserWindow.getAllWindows().length
    }, own)
    await sheet.waitForTimeout(4000)
    await start(sheet)
    await type(sheet, ['Sales', '10', '12', '9'])
    await sheet.keyboard.press('Control+Home')
    await sheet.keyboard.press('Shift+ArrowDown')
    await sheet.keyboard.press('Shift+ArrowDown')
    await sheet.keyboard.press('Shift+ArrowDown')
    await sheet.getByRole('button', { name: '삽입', exact: true }).click()
    await sheet.getByRole('button', { name: '추천 차트' }).click()
    await sheet.locator('.recommended-charts-grid button').first().click()
    await expect(sheet.locator('.xlsx-chart')).toBeVisible()
    await sheet.waitForTimeout(1000)
    await closeSheet(launched.app)
    await closed(sheet)
    await page.waitForTimeout(500)
    await save(page)
    await expect.poll(() => sheetXml(file), { timeout: 20_000 }).toContain('<v>12</v>')
    const png = Buffer.from((await pictures(file))[0]!.png, 'base64')
    if (process.env.WORDPAD2_SHEET_OUT) await writeFile(process.env.WORDPAD2_SHEET_OUT, png)
    const parts = Object.keys((await JSZip.loadAsync(workbookOf(png)!)).files)
    expect(parts.some((name) => name.startsWith('xl/charts/'))).toBe(true)
    // far wider than the one column: the chart stands beside it
    expect(png.readUInt32BE(16)).toBeGreaterThan(600)
    expect((await readFile(own)).equals(before)).toBe(true)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-sheet-hwp-2')
  }
})
