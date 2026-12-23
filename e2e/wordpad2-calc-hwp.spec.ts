// wordpad2 fork: the calculation table (계산표) of the Hangul editor in the built app: put in, saved,
// opened again with a double click, changed and undone. The file is read back with the engine.
import { execFile } from 'node:child_process'
import { copyFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { test, expect, type Page } from '@playwright/test'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

test.use({ actionTimeout: 15_000 })

const win = (page: Page) => page.getByRole('dialog', { name: '계산표' })
const doneButton = (page: Page) => win(page).getByRole('button', { name: '문서에 넣기' })
const ready = (page: Page) => expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
const type = async (page: Page, cells: string[]) => {
  for (const cell of cells) {
    await page.keyboard.type(cell)
    await page.keyboard.press('Enter')
  }
}

/** Ctrl+S belongs to the app menu, which Playwright's keys do not reach */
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

/** the first table's column A and the fields of the document, as the engine reads the file */
const READ = `
import { readFileSync } from 'node:fs'
const { default: init, HwpDocument } = await import('./vendor/rhwp-core/rhwp.js')
await init({ module_or_path: readFileSync('vendor/rhwp-core/rhwp_bg.wasm') })
const doc = new HwpDocument(readFileSync(process.argv[1]))
const out = { cells: [], fields: JSON.parse(doc.getFieldList()).map((f) => f.command) }
for (let control = 0; control < 6 && !out.cells.length; control++)
  try {
    const { rowCount, colCount } = JSON.parse(doc.getTableDimensions(0, 0, control))
    for (let r = 0; r < rowCount; r++)
      out.cells.push(doc.getTextInCell(0, 0, control, r * colCount, 0, 0, 99))
  } catch {}
console.log(JSON.stringify(out))`
const readBack = async (file: string) => {
  const args = ['--input-type=module', '-e', READ, file]
  const { stdout } = await promisify(execFile)(process.execPath, args, { cwd: resolve('.') })
  return stdout
}

test('Hangul: a calculation table keeps its formulas as fields', async () => {
  test.setTimeout(180_000)
  const file =
    process.env.WORDPAD2_CALC_HWP ?? join(await mkdtemp(join(tmpdir(), 'wp2-calc-hwp-')), 'a.hwp')
  await copyFile(resolve('apps/hwp/src/renderer/assets/blank.hwp'), file)
  const launch = async () => {
    const launched = await launchShell({
      onboardingSeen: true,
      lang: 'ko',
      videoDir: 'wordpad2-calc-hwp',
      openFile: file,
    })
    const page = await waitForPageWithUrl(launched.app, '://hwp/')
    await page.waitForSelector('.hwp-app[data-phase="ready"]', { timeout: 60_000 })
    return { launched, page, studio: page.frameLocator('.hwp-editor-host iframe') }
  }

  let { launched, page, studio } = await launch()
  try {
    await studio.locator('#ieum-calc-table').click()
    await ready(page)
    await type(page, ['값', '1000', '2500', '=SUM(A2:A3)', '=IF(A4>4000,"큼","작음")'])
    await doneButton(page).click()
    await expect(win(page)).toBeHidden()
    await page.waitForTimeout(500)
    await page.screenshot({ path: screenshotPath('wordpad2-calc-hwp') })
    await save(page)
    await expect.poll(() => readBack(file)).toContain('["값","1000","2500","3500","작음"]')
    expect(await readBack(file)).toContain('=SUM(A2:A3)??')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-hwp-1')
  }

  ;({ launched, page, studio } = await launch())
  try {
    const canvas = studio.locator('#scroll-content canvas').first()
    const box = (await canvas.boundingBox())!
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height * 0.125)
    await ready(page)
    await page.keyboard.press('ArrowDown')
    await type(page, ['4000'])
    await doneButton(page).click()
    await expect(win(page)).toBeHidden()
    await save(page)
    await expect.poll(() => readBack(file)).toContain('["값","4000","2500","6500","큼"]')
    // one undo takes the whole change back
    await page.keyboard.press('Control+z')
    await save(page)
    await expect.poll(() => readBack(file)).toContain('["값","1000","2500","3500","작음"]')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-hwp-2')
  }
})
