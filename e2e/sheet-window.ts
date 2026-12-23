// wordpad2 fork: the spreadsheet window a document editor opens (스프레드시트 넣기), as the tests drive it
import { expect, type ElectronApplication, type Page } from '@playwright/test'
import { waitForPageWithUrl } from './helpers'

export const sheetWindow = async (app: ElectronApplication) => {
  const sheet = await waitForPageWithUrl(app, 'sheetPicture=1')
  const put = sheet.getByRole('button', { name: '문서에 넣기' })
  await expect(put).toBeEnabled({ timeout: 60_000 })
  await sheet.waitForTimeout(1500)
  return { sheet, put }
}
export const type = async (sheet: Page, cells: string[]) => {
  for (const cell of cells) {
    await sheet.keyboard.type(cell)
    await sheet.keyboard.press('Enter')
    await sheet.waitForTimeout(150)
  }
}
export const start = async (sheet: Page) => {
  const grid = (await sheet.locator('#univer-container').boundingBox())!
  await sheet.mouse.click(grid.x + grid.width / 2, grid.y + grid.height / 2)
  await sheet.keyboard.press('Control+Home')
}
export const closed = (sheet: Page) =>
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
