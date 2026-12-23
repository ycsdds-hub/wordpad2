// wordpad2 fork: the calculation table (계산표) of the Word editor in the built app: put in, saved as
// Word's own formula fields, opened again and changed.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import JSZip from 'jszip'
import { buildDocx } from '../packages/docx-engine/tests/helpers/build-docx'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

test.use({ actionTimeout: 15_000 })

const win = (page: Page) => page.getByRole('dialog', { name: '계산표' })
const doneButton = (page: Page) => win(page).getByRole('button', { name: '문서에 넣기' })
const xmlOf = async (file: string) =>
  (await JSZip.loadAsync(await readFile(file))).file('word/document.xml')!.async('string')

test('a calculation table is put in a Word document, kept as formula fields and changed again', async () => {
  test.setTimeout(180_000)
  const root = await mkdtemp(join(tmpdir(), 'wordpad2-calc-word-'))
  const file = process.env.WORDPAD2_CALC_DOCX ?? join(root, 'calc.docx')
  const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`
  await writeFile(file, await buildDocx({ bodyXml: p('예산') + p('끝 문단') }))
  const launch = () =>
    launchShell({
      onboardingSeen: true,
      lang: 'ko',
      videoDir: 'wordpad2-calc-word',
      openFile: file,
    })

  let launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://docs/')
    const editor = page.locator('.doc-page')
    await editor.getByText('예산').click()
    await page.getByRole('button', { name: '삽입', exact: true }).click()
    await page.getByRole('button', { name: '계산표', exact: true }).click()
    await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
    for (const cell of ['값', '1000', '2500', '=SUM(A2:A3)']) {
      await page.keyboard.type(cell)
      await page.keyboard.press('Enter')
    }
    // the shortcuts of the document stay out of the window
    await page.keyboard.press('Control+b')
    await page.keyboard.type('=IF(A2>1,"큼","작음")')
    await doneButton(page).click()
    await expect(win(page)).toBeHidden()
    const cells = editor.locator('.doc-table td')
    await expect(cells).toHaveText(['값', '1000', '2500', '3500', '큼'])
    await page.screenshot({ path: screenshotPath('wordpad2-calc-word') })
    await page.keyboard.press('Control+s')
    await expect.poll(() => xmlOf(file)).toContain('=SUM(A2:A3)')
    expect(await xmlOf(file)).toContain('ADDIN WPCALC')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-word-1')
  }

  launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://docs/')
    const cells = page.locator('.doc-page .doc-table td')
    await expect(cells).toHaveText(['값', '1000', '2500', '3500', '큼'])
    await cells.nth(3).dblclick()
    await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
    await page.keyboard.press('ArrowDown')
    await page.keyboard.type('4000')
    await page.keyboard.press('Enter')
    await doneButton(page).click()
    await expect(cells).toHaveText(['값', '4000', '2500', '6500', '큼'])

    // one undo takes the whole change back, and only it
    await page.keyboard.press('Control+z')
    await expect(cells).toHaveText(['값', '1000', '2500', '3500', '큼'])

    // giving up leaves the document alone
    await cells.nth(1).dblclick()
    await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
    await page.keyboard.type('7')
    await win(page).getByRole('button', { name: '취소' }).click()
    await expect(cells).toHaveText(['값', '1000', '2500', '3500', '큼'])
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-word-2')
  }
})
