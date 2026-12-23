// wordpad2 fork: the calculation table (계산표) of the HTML and PowerPoint editors in the built app: put
// in, saved, opened again with a double click, changed and undone.
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import JSZip from 'jszip'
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
const FIRST = ['값', '1000', '2500', '=SUM(A2:A3)']

test('HTML: a calculation table keeps its formulas in the page', async () => {
  test.setTimeout(180_000)
  const file = join(await mkdtemp(join(tmpdir(), 'wordpad2-calc-html-')), 'calc.html')
  await writeFile(
    file,
    '<!doctype html>\n<html>\n<body>\n<p>예산</p>\n<p>끝</p>\n</body>\n</html>\n',
  )
  const launch = () =>
    launchShell({
      onboardingSeen: true,
      lang: 'ko',
      videoDir: 'wordpad2-calc-html',
      openFile: file,
    })

  let launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://html/')
    const frame = page.frameLocator('.preview-frame')
    await frame.getByText('예산').click()
    await page.locator('.ribbon').getByRole('button', { name: '계산표', exact: true }).click()
    await ready(page)
    await type(page, FIRST)
    await doneButton(page).click()
    await expect(win(page)).toBeHidden()
    await expect(frame.locator('td')).toHaveText(['값', '1000', '2500', '3500'])
    await page.screenshot({ path: screenshotPath('wordpad2-calc-html') })
    await page.keyboard.press('Control+s')
    await expect.poll(() => readFile(file, 'utf8')).toContain('=SUM(A2:A3)')
    expect(await readFile(file, 'utf8')).toMatch(/<p>예산<\/p>\s*<table/)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-html-1')
  }

  launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://html/')
    const cells = page.frameLocator('.preview-frame').locator('td')
    await expect(cells).toHaveText(['값', '1000', '2500', '3500'])
    await cells.nth(3).dblclick()
    await ready(page)
    await page.keyboard.press('ArrowDown')
    await type(page, ['4000'])
    await doneButton(page).click()
    await expect(cells).toHaveText(['값', '4000', '2500', '6500'])
    // one undo takes the whole change back
    await page.keyboard.press('Control+z')
    await expect(cells).toHaveText(['값', '1000', '2500', '3500'])
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-html-2')
  }
})

test('PowerPoint: a calculation table keeps its formulas beside the cells', async () => {
  test.setTimeout(180_000)
  const file =
    process.env.WORDPAD2_CALC_PPTX ??
    join(await mkdtemp(join(tmpdir(), 'wordpad2-calc-pptx-')), 'calc.pptx')
  const zip = new JSZip()
  const parts = resolve('e2e/assets/font-manager-rubik')
  for (const entry of await readdir(parts, { recursive: true, withFileTypes: true }))
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name)
      zip.file(relative(parts, path).replaceAll('\\', '/'), await readFile(path))
    }
  await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }))
  const launch = () =>
    launchShell({
      onboardingSeen: true,
      lang: 'ko',
      videoDir: 'wordpad2-calc-pptx',
      openFile: file,
    })
  // Ctrl+S belongs to the app menu, which Playwright's keys do not reach
  const saveButton = (page: Page) => page.locator('.qa-btn').filter({ visible: true }).first()
  const xml = async () =>
    (await JSZip.loadAsync(await readFile(file))).file('ppt/slides/slide1.xml')!.async('string')

  let launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://slides/')
    await expect(page.locator('.stage-wrap canvas').first()).toBeVisible()
    await page.getByRole('button', { name: '삽입', exact: true }).click()
    await page.getByRole('button', { name: '계산표', exact: true }).click()
    await ready(page)
    await type(page, FIRST)
    // the shortcuts of the slide stay out of the window
    await page.keyboard.press('Delete')
    await doneButton(page).click()
    await expect(win(page)).toBeHidden()
    await page.waitForTimeout(500)
    await page.screenshot({ path: screenshotPath('wordpad2-calc-pptx') })
    await saveButton(page).click()
    await expect.poll(xml).toContain('=SUM(A2:A3)')
    expect(await xml()).toContain('<a:t>3500</a:t>')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-pptx-1')
  }

  launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://slides/')
    await expect(page.locator('.stage-wrap canvas').first()).toBeVisible()
    const box = (await page.locator('.stage-zoom-box canvas').first().boundingBox())!
    // the canvas goes past the 16:9 slide by the same length on every side; the table starts at 10.5%
    const height = (box.width - box.height) / (16 / 9 - 1)
    const at = {
      x: box.x + box.width / 2,
      y: box.y + (box.height - height) / 2 + height * 0.13,
    }
    await page.mouse.dblclick(at.x, at.y)
    await ready(page)
    await page.keyboard.press('ArrowDown')
    await type(page, ['4000'])
    await doneButton(page).click()
    await expect(win(page)).toBeHidden()
    // one undo takes the whole change back: the slide is again what the file holds
    await expect(saveButton(page)).toBeEnabled()
    await page.keyboard.press('Control+z')
    await expect(saveButton(page)).toBeDisabled()
    await page.keyboard.press('Control+y')
    await saveButton(page).click()
    await expect.poll(xml).toContain('<a:t>6500</a:t>')
    expect(await xml()).toContain('=SUM(A2:A3)')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-pptx-2')
  }
})
