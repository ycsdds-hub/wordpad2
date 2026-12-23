// wordpad2 fork: the calculation table (계산표) of the whiteboard in the built app: put in, opened again
// with a double click, changed and undone. Saving is covered by apps/whiteboard/tests/calc-table.
import { test, expect, type Page } from '@playwright/test'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

test.use({ actionTimeout: 15_000 })

const win = (page: Page) => page.getByRole('dialog', { name: '계산표' })
const doneButton = (page: Page) => win(page).getByRole('button', { name: '문서에 넣기' })
const type = async (page: Page, cells: string[]) => {
  await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
  for (const cell of cells) {
    await page.keyboard.type(cell)
    await page.keyboard.press('Enter')
  }
}

test('Whiteboard: a calculation table keeps its formulas beside the cells', async () => {
  test.setTimeout(120_000)
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    videoDir: 'wordpad2-calc-whiteboard',
  })
  try {
    await launched.page.locator('.quick-card[data-tip=".whiteboard"]').click()
    const page = await waitForPageWithUrl(launched.app, '://whiteboard/')
    await page.getByRole('button', { name: '계산표', exact: true }).click()
    await type(page, ['값', '1000', '2500', '=SUM(A2:A3)'])
    // the shortcuts of the board stay out of the window
    await page.keyboard.press('Delete')
    await doneButton(page).click()
    await expect(win(page)).toBeHidden()
    const table = page.locator('[data-object-kind="table"]')
    await expect(table).toHaveCount(1)
    await expect(table).toContainText(/값\s*1000\s*2500\s*3500/)
    await page.screenshot({ path: screenshotPath('wordpad2-calc-whiteboard') })

    await table.dblclick()
    await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
    await page.keyboard.press('ArrowDown')
    await type(page, ['4000'])
    await doneButton(page).click()
    await expect(table).toContainText(/값\s*4000\s*2500\s*6500/)
    // one undo takes the whole change back
    await page.keyboard.press('Control+z')
    await expect(table).toContainText(/값\s*1000\s*2500\s*3500/)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-whiteboard')
  }
})
