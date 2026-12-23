// wordpad2 fork: the HWP editor's font menu opens on all fonts, and a typed size applies when the box is left
import { expect, test } from '@playwright/test'
import { copyFile, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { closeAndSaveVideo, launchShell, screenshotPath, waitForPageWithUrl } from './helpers'

test('HWP font menu and size box work by mouse', async () => {
  test.setTimeout(180_000)
  const file = join(await mkdtemp(join(tmpdir(), 'wp2-font-')), 'blank.hwp')
  await copyFile(
    join(__dirname, '..', 'apps', 'hwp', 'src', 'renderer', 'assets', 'blank.hwp'),
    file,
  )
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    openFile: file,
    recordVideo: false,
  })
  try {
    const hwp = await waitForPageWithUrl(launched.app, '://hwp/')
    await hwp.waitForSelector('.hwp-app[data-phase="ready"]', { timeout: 90_000 })
    const frame = hwp.frameLocator('.hwp-editor-host iframe')
    const box = (await hwp.locator('.hwp-editor-host iframe').boundingBox())!
    await hwp.mouse.click(box.x + box.width * 0.4, box.y + 300)
    await hwp.keyboard.type('가나다라 font test')
    const y = box.y + 290
    const selectByDrag = async () => {
      await hwp.mouse.move(box.x + 360, y)
      await hwp.mouse.down()
      await hwp.mouse.move(box.x + 150, y, { steps: 8 })
      await hwp.mouse.up()
    }
    const caretInText = async () => {
      await hwp.mouse.click(box.x + 250, y)
      await hwp.waitForTimeout(300)
    }
    const fontSize = frame.locator('#font-size')
    const fontName = frame.locator('#font-name')

    // size: type 18, then click back into the text without Enter
    await selectByDrag()
    await fontSize.click({ clickCount: 3 })
    await hwp.keyboard.type('18')
    await caretInText()
    await expect(fontSize).toHaveValue('18.0')

    // size: type 22, then Tab out
    await selectByDrag()
    await fontSize.click({ clickCount: 3 })
    await hwp.keyboard.type('22')
    await hwp.keyboard.press('Tab')
    await caretInText()
    await expect(fontSize).toHaveValue('22.0')

    // Enter still applies (once)
    await selectByDrag()
    await fontSize.click({ clickCount: 3 })
    await hwp.keyboard.type('14')
    await hwp.keyboard.press('Enter')
    await caretInText()
    await expect(fontSize).toHaveValue('14.0')

    // font: the menu opens on 모든 글꼴, where 바탕 is (the document starts in 맑은 고딕)
    await selectByDrag()
    await fontName.click()
    const menu = frame.locator('.font-picker-menu')
    await expect(menu.locator('.font-picker-category.active')).toHaveText('모든 글꼴')
    // only OS and free fonts: no ◆ font sets, no 함초롬, no document-font or font-set tab
    await expect(menu.locator('.font-picker-category')).toHaveText([
      '모든 글꼴',
      '현재 글꼴',
      '시스템 글꼴',
      '추가 글꼴…',
    ])
    const offered = await menu.locator('.font-picker-option').allTextContents()
    expect(offered.filter((name) => name.includes('◆') || name.includes('함초롬'))).toEqual([])
    await menu
      .locator('.font-picker-option', { hasText: /^바탕$/ })
      .first()
      .click()
    await caretInText()
    await expect(fontName).toHaveValue('바탕')
    await hwp.screenshot({ path: screenshotPath('wordpad2-hwp-font') })
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-hwp-font')
  }
})

// a new document, nothing selected: the choice waits for the next text and must not look lost
test('HWP font and size chosen at the caret survive a click in the page', async () => {
  test.setTimeout(120_000)
  const launched = await launchShell({ onboardingSeen: true, lang: 'ko', recordVideo: false })
  try {
    const home = await launched.app.firstWindow()
    await home.waitForFunction(() => 'aiOffice' in window)
    await home.evaluate(() =>
      (window as never as { aiOffice: { newHwp(): Promise<void> } }).aiOffice.newHwp(),
    )
    const hwp = await waitForPageWithUrl(launched.app, '://hwp/')
    await hwp.waitForSelector('.hwp-app[data-phase="ready"]', { timeout: 60_000 })
    const frame = hwp.frameLocator('.hwp-editor-host iframe')
    const box = (await hwp.locator('.hwp-editor-host iframe').boundingBox())!
    const fontName = frame.locator('#font-name')
    const fontSize = frame.locator('#font-size')
    const clickAt = async (x: number) => {
      await hwp.mouse.click(box.x + x, box.y + 290)
      await hwp.waitForTimeout(300)
    }
    const boxes = async (font: string, size: string) => {
      await expect(fontName).toHaveValue(font)
      await expect(fontSize).toHaveValue(size)
    }
    // a font this PC has, so no notice about missing fonts
    await expect(fontName).toHaveValue('맑은 고딕')
    await expect(hwp.locator('.hwp-notice')).toHaveCount(0)
    await clickAt(500)
    await hwp.keyboard.type('가나다라마바사아자차')
    await boxes('맑은 고딕', '10.0')
    await fontName.click()
    await frame
      .locator('.font-picker-menu .font-picker-option', { hasText: /^바탕$/ })
      .first()
      .click()
    await fontSize.click({ clickCount: 3 })
    await hwp.keyboard.type('20')
    // back into the page, at the caret's own place (the end of the line)
    await clickAt(600)
    await boxes('바탕', '20.0')
    // and to another place in the text: the choice goes along
    await clickAt(250)
    await boxes('바탕', '20.0')
    await hwp.keyboard.type('새글')
    await boxes('바탕', '20.0')
    await hwp.screenshot({ path: screenshotPath('wordpad2-hwp-caret-font') })
    // typed: from here a click shows the format of the text it lands in
    await clickAt(225)
    await boxes('맑은 고딕', '10.0')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-hwp-caret-font')
  }
})

// Korean goes in by replacing the syllable as it is composed; keyboard.type skips that
test('HWP size chosen at the caret holds while Korean is composed', async () => {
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
    const box = (await hwp.locator('.hwp-editor-host iframe').boundingBox())!
    const fontSize = frame.locator('#font-size')
    const cdp = await hwp.context().newCDPSession(hwp)
    const compose = async (...steps: string[]) => {
      for (const text of steps) {
        await cdp.send('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 })
        await hwp.waitForTimeout(40)
      }
      await cdp.send('Input.insertText', { text: steps.at(-1)! })
      await hwp.waitForTimeout(100)
    }
    await hwp.mouse.click(box.x + 400, box.y + 290)
    await fontSize.click({ clickCount: 3 })
    await hwp.keyboard.type('20')
    await hwp.keyboard.press('Enter')
    await compose('ㅎ', '하', '한')
    await expect(fontSize).toHaveValue('20.0')
    await compose('ㄱ', '그', '글')
    await hwp.keyboard.press('Enter')
    await compose('ㅋ', '크')
    await expect(fontSize).toHaveValue('20.0')
    // undone and done again, it is still 20
    for (let i = 0; i < 6; i++) await hwp.keyboard.press('Control+z')
    await expect(fontSize).toHaveValue('10.0')
    for (let i = 0; i < 6; i++) await hwp.keyboard.press('Control+Shift+z')
    await expect(fontSize).toHaveValue('20.0')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-hwp-ime-size')
  }
})

// a Korean/English autocorrect program takes the Latin letters back with Backspace and types
// the Korean; as the first words of a paragraph they left it empty, and the format was lost
test('HWP font and size chosen at the caret outlive deleting the first word', async () => {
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
    const box = (await hwp.locator('.hwp-editor-host iframe').boundingBox())!
    const fontName = frame.locator('#font-name')
    const fontSize = frame.locator('#font-size')
    await hwp.mouse.click(box.x + 400, box.y + 290)
    await expect(async () => {
      await hwp.keyboard.press('Escape')
      await fontName.click()
      await frame
        .locator('.font-picker-option')
        .filter({ hasText: /^바탕$/ })
        .click({ timeout: 2000 })
    }).toPass({ timeout: 30_000 })
    await fontSize.click({ clickCount: 3 })
    await hwp.keyboard.type('20')
    await hwp.keyboard.press('Enter')
    const boxes = async () => {
      await hwp.waitForTimeout(300)
      return [await fontName.inputValue(), await fontSize.inputValue()]
    }
    await hwp.keyboard.type('gksrmf')
    expect(await boxes()).toEqual(['바탕', '20.0'])
    for (let i = 0; i < 6; i++) await hwp.keyboard.press('Backspace')
    expect(await boxes()).toEqual(['바탕', '20.0'])
    const cdp = await hwp.context().newCDPSession(hwp)
    const compose = async (...steps: string[]) => {
      for (const text of steps) {
        await cdp.send('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 })
        await hwp.waitForTimeout(40)
      }
      await cdp.send('Input.insertText', { text: steps.at(-1)! })
      await hwp.waitForTimeout(100)
    }
    await compose('ㅎ', '하', '한')
    await compose('ㄱ', '그', '글')
    expect(await boxes()).toEqual(['바탕', '20.0'])
    // Korean taken back for English, and at once
    for (let i = 0; i < 2; i++) await hwp.keyboard.press('Backspace')
    await hwp.keyboard.type('word')
    expect(await boxes()).toEqual(['바탕', '20.0'])
    // a choice in the middle of a line
    await hwp.keyboard.press('ArrowLeft')
    await hwp.keyboard.press('ArrowRight')
    await fontSize.click({ clickCount: 3 })
    await hwp.keyboard.type('30')
    await hwp.keyboard.press('Enter')
    await hwp.keyboard.type('ab')
    for (let i = 0; i < 2; i++) await hwp.keyboard.press('Backspace')
    expect(await boxes()).toEqual(['바탕', '30.0'])
    // Backspace past its start is back in the older text
    await hwp.keyboard.press('Backspace')
    expect(await boxes()).toEqual(['바탕', '20.0'])
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-hwp-first-word')
  }
})

test('HWP font size is picked from a list, or typed', async () => {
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
    const box = (await hwp.locator('.hwp-editor-host iframe').boundingBox())!
    const fontSize = frame.locator('#font-size')
    const list = frame.locator('#font-size-list')
    await hwp.mouse.click(box.x + 400, box.y + 290)
    await list.focus()
    await expect(list).toHaveValue('10')
    await list.selectOption('24')
    await expect(fontSize).toHaveValue('24.0')
    // no click back in the page: the typing goes on there
    await hwp.keyboard.type('abc')
    await hwp.waitForTimeout(300)
    await expect(fontSize).toHaveValue('24.0')
    // a selection
    await hwp.keyboard.press('Control+a')
    await list.selectOption('10.5')
    await hwp.keyboard.press('ArrowRight')
    await expect(fontSize).toHaveValue('10.5')
    await hwp.keyboard.type('d')
    await hwp.waitForTimeout(300)
    await expect(fontSize).toHaveValue('10.5')
    // typed: a size that is not in the list marks none there
    await fontSize.click({ clickCount: 3 })
    await hwp.keyboard.type('19')
    await hwp.keyboard.press('Enter')
    await expect(fontSize).toHaveValue(/^19/)
    await list.focus()
    await expect(list).toHaveValue('')
    // the arrow at the right end is the list's, the number is the box's
    const at = await list.evaluate((el) => {
      const r = el.getBoundingClientRect()
      const hit = (x: number) => document.elementFromPoint(x, r.top + r.height / 2)?.id
      return [hit(r.left + 15), hit(r.right - 8)]
    })
    expect(at).toEqual(['font-size', 'font-size-list'])
    await hwp.screenshot({ path: screenshotPath('wordpad2-hwp-size-list') })
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-hwp-size-list')
  }
})
