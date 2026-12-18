// wordpad2 fork: the app shows its own name and logo, and credits the app it is built from at first launch
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { launchShell, closeAndSaveVideo, screenshotPath } from './helpers'

test('first launch: wordpad2 logo, and a note on the app it is built from', async () => {
  const launched = await launchShell({ onboardingSeen: false, lang: 'ko', recordVideo: false })
  try {
    const page = launched.page
    const credit = page.locator('.onb-credit')
    await expect(credit).toBeVisible({ timeout: 20_000 })
    await expect(credit).toContainText('이음오피스(IeumOffice)')
    await expect(credit).toContainText('Apache License 2.0')
    await page.screenshot({ path: screenshotPath('wordpad2-brand-onboarding') })
    const overflow = () =>
      page.locator('.onb-stage').evaluate((el) => el.scrollWidth - el.clientWidth)
    // the note fits the card: no sideways scrollbar
    expect(await overflow()).toBe(0)
    // nothing else on the welcome screen names the upstream app
    const welcome = (await page.locator('.onb-card, [role="dialog"]').first().innerText()).replace(
      await credit.innerText(),
      '',
    )
    expect(welcome).not.toMatch(/IeumOffice|이음오피스|GenOffice/)
    // the sidebar logo is the wordpad2 lockup
    const src = await page.locator('img.logo-lockup').getAttribute('src')
    expect(src).toBeTruthy()
    const logo = await readFile(
      join(__dirname, '../apps/shell/src/renderer/src/assets/genoffice-logo.svg'),
      'utf8',
    )
    expect(logo).toContain('wordpad2 logo lockup')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-brand')
  }
})
