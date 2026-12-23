// wordpad2 fork: the line spacing box stands by the paragraph buttons under its own name
import { expect, test } from '@playwright/test'
import { closeAndSaveVideo, launchShell, screenshotPath, waitForPageWithUrl } from './helpers'

test('HWP line spacing sits with the paragraph buttons, named, and works', async () => {
  test.setTimeout(180_000)
  const launched = await launchShell({ onboardingSeen: true, lang: 'ko', recordVideo: false })
  try {
    const home = await launched.app.firstWindow()
    await home.waitForFunction(() => 'aiOffice' in window)
    await home.evaluate(() =>
      (window as never as { aiOffice: { newHwp(): Promise<void> } }).aiOffice.newHwp(),
    )
    const hwp = await waitForPageWithUrl(launched.app, '://hwp/')
    await hwp.waitForSelector('.hwp-app[data-phase="ready"]', { timeout: 90_000 })
    const frame = hwp.frameLocator('.hwp-editor-host iframe')
    const box = frame.locator('#linespacing-select')
    const shape = () =>
      frame.locator('#style-bar').evaluate((bar) => {
        const at = (selector: string) => bar.querySelector(selector)!.getBoundingClientRect()
        const label = bar.querySelector('label[for="linespacing-select"]')!
        return {
          width: innerWidth,
          fits: bar.scrollWidth <= bar.clientWidth,
          oneRow: Math.abs(at('#linespacing-select').top - at('#font-name').top) < 12,
          afterColor: at('#linespacing-select').left > at('.sb-color-group').left,
          named: getComputedStyle(label).display !== 'none',
        }
      })
    for (const width of [1360, 1000, 970, 860, 840]) {
      await frame.locator('#style-bar').evaluate((_, w) => {
        const host = parent.document.querySelector<HTMLElement>('.hwp-editor-host iframe')!
        host.style.width = `${w}px`
        host.style.maxWidth = 'none'
      }, width)
      await expect
        .poll(shape)
        .toEqual({
          width,
          fits: true,
          oneRow: true,
          afterColor: true,
          named: ![970, 840].includes(width),
        })
      await hwp.screenshot({ path: screenshotPath(`wordpad2-hwp-line-spacing-${width}`) })
    }
    await box.selectOption('200')
    await frame.locator('#btn-ls-up').click()
    await expect(box).toHaveValue('205')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-hwp-line-spacing')
  }
})
