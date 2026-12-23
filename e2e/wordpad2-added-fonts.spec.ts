// wordpad2 fork: the font lists hold the system's fonts; Settings > Fonts adds others.
// Installs and downloads nothing (apps/shell/tests/added-fonts.test.ts covers those).
import { expect, test } from '@playwright/test'
import { closeAndSaveVideo, launchShell, screenshotPath, waitForPageWithUrl } from './helpers'

type Home = {
  aiOffice: {
    newHwp(): Promise<void>
    newDoc(): Promise<void>
    fontSettings(): Promise<{ installed: Array<{ family: string; added: boolean }> }>
  }
}

test('a font of this PC reaches the font lists once it is added', async () => {
  test.setTimeout(180_000)
  const launched = await launchShell({ onboardingSeen: true, lang: 'ko', recordVideo: false })
  try {
    const home = await launched.app.firstWindow()
    await home.waitForFunction(() => 'aiOffice' in window)
    const { installed } = await home.evaluate(() =>
      (window as never as Home).aiOffice.fontSettings(),
    )
    expect(installed.every((font) => !font.added)).toBe(true)
    const family = installed.find((font) => /^[가-힣 ]+$/.test(font.family))?.family
    test.skip(!family, 'this PC has no Korean font besides its own')

    await home.evaluate(() => (window as never as Home).aiOffice.newHwp())
    const hwp = await waitForPageWithUrl(launched.app, '://hwp/')
    await hwp.waitForSelector('.hwp-app[data-phase="ready"]', { timeout: 90_000 })
    const frame = hwp.frameLocator('.hwp-editor-host iframe')
    const names = async () => {
      await frame.locator('body').press('Escape')
      await frame.locator('#font-name').click()
      const found = await frame.locator('.font-picker-menu .font-picker-option').allTextContents()
      return found.map((name) => name.trim())
    }
    // the list fills a moment after the editor opens
    await expect.poll(names, { timeout: 30_000 }).toContain('맑은 고딕')
    expect(await names()).not.toContain(family)

    // the menu's own button opens the settings page
    await frame.locator('.font-picker-more').click()
    await expect(home.getByRole('heading', { name: '글꼴', exact: true })).toBeVisible()
    await expect(
      home.getByRole('button', { name: '내려받기: 나눔고딕', exact: true }),
    ).toBeVisible()
    await home.screenshot({ path: screenshotPath('wordpad2-added-fonts') })
    await home.getByRole('checkbox', { name: family!, exact: false }).first().check()
    await expect.poll(names, { timeout: 15_000 }).toContain(family)

    await home.evaluate(() => (window as never as Home).aiOffice.newDoc())
    const docs = await waitForPageWithUrl(launched.app, '://docs/')
    await docs.locator('.rb-font-group .rb-combo-caret').first().click()
    const menu = docs.locator('.rb-font-family-menu')
    await expect(menu).toContainText(family!, { timeout: 15_000 })
    await expect(menu).not.toContainText('Pretendard')
    await expect(menu).not.toContainText('Hiragino')
    await docs.screenshot({ path: screenshotPath('wordpad2-added-fonts-docs') })
    await menu.locator('.rb-font-more').click()
    await expect(home.getByRole('checkbox', { name: family!, exact: false }).first()).toBeChecked()
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-added-fonts')
  }
})
