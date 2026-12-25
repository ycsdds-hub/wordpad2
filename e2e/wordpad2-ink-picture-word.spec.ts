// wordpad2 fork: what is drawn in a Word document can be picked, moved, recolored and laid out with
// the text like a picture, goes back to live strokes, also after reopening; and a picture from a
// file, here in a table cell, is laid out from the same menu. In the built app.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import JSZip from 'jszip'
import { buildDocx } from '../packages/docx-engine/tests/helpers/build-docx'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

test.use({ actionTimeout: 15_000 })

const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`
const TABLE =
  '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid>' +
  `<w:tr><w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${p('칸')}</w:tc></w:tr></w:tbl>`
/** 60 x 40 px, gray */
const PICTURE =
  'iVBORw0KGgoAAAANSUhEUgAAADwAAAAoCAAAAACH0MYjAAAAIUlEQVR4nO3LMQEAAAwCIKMb3Q7bCz/pQ2RZlmVZluWrARiwsD3s0TuZAAAAAElFTkSuQmCC'
const LONG = '그림 옆으로 글이 흐르는지 보는 긴 문단입니다. '.repeat(12)

test('a drawing is picked, laid out like a picture, and drawn again', async () => {
  test.setTimeout(180_000)
  const root = await mkdtemp(join(tmpdir(), 'wordpad2-ink-picture-'))
  const file = process.env.WORDPAD2_INK_DOCX ?? join(root, 'ink.docx')
  await writeFile(file, await buildDocx({ bodyXml: p('첫 문단') + p(LONG) + TABLE + p('끝') }))
  const launch = () =>
    launchShell({
      onboardingSeen: true,
      lang: 'ko',
      videoDir: 'wordpad2-ink-picture',
      openFile: file,
    })
  const documentXml = async () =>
    (await JSZip.loadAsync(await readFile(file))).file('word/document.xml')!.async('string')
  const strokes = (page: Page) => page.locator('.ink-svg path')
  const picked = (page: Page) => page.locator('.ink-picked')
  const tool = (page: Page, name: string) =>
    page.locator('.ribbon').getByRole('button', { name, exact: true })
  const layout = async (page: Page, name: string) => {
    await tool(page, '텍스트 줄 바꿈').click()
    await page.locator('.layout-menu').getByRole('button', { name, exact: true }).click()
  }
  const drag = async (page: Page, from: [number, number], to: [number, number]) => {
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2)
    await page.mouse.move(...to)
    await page.mouse.up()
  }
  const save = async (page: Page, wanted: RegExp) => {
    await page.keyboard.press('Control+s')
    await expect.poll(documentXml, { timeout: 20_000 }).toMatch(wanted)
  }

  let launched = await launch()
  try {
    let page = await waitForPageWithUrl(launched.app, '://docs/')
    const long = page.locator('.ProseMirror p', { hasText: '긴 문단' })
    await long.click()
    await tool(page, '그리기').click()
    await tool(page, '펜').click()
    const box = (await long.boundingBox())!
    const x = box.x + 60
    const y = box.y + 12
    await drag(page, [x, y], [x + 90, y + 40])
    await drag(page, [x, y + 40], [x + 90, y])
    await expect(strokes(page)).toHaveCount(2)

    // one click takes both lines; a drag moves them; a color goes to them
    await tool(page, '그림 고르기').click()
    await page.mouse.click(x + 45, y + 20)
    await expect(picked(page)).toHaveCount(1)
    const before = (await picked(page).boundingBox())!
    await drag(page, [x + 45, y + 20], [x + 75, y + 30])
    const after = (await picked(page).boundingBox())!
    expect(after.x - before.x).toBeCloseTo(30, 0)
    expect(after.y - before.y).toBeCloseTo(10, 0)
    const color = await strokes(page).first().getAttribute('stroke')
    await page.locator('.ribbon .ink-swatch:not(.active)').first().click()
    await expect(strokes(page).first()).not.toHaveAttribute('stroke', color!)

    // behind the text, where it stays in place, and undo gives the strokes back
    await layout(page, '텍스트 뒤')
    await expect(strokes(page)).toHaveCount(0)
    const image = page.locator('.ProseMirror .doc-protected img')
    await expect(image).toHaveCount(1)
    const behind = (await image.boundingBox())!
    expect(Math.abs(behind.x - after.x)).toBeLessThan(3)
    expect(Math.abs(behind.y - after.y)).toBeLessThan(3)
    await page.screenshot({ path: screenshotPath('wordpad2-ink-behind.png') })
    await page.keyboard.press('Control+z')
    await expect(image).toHaveCount(0)
    await expect(strokes(page)).toHaveCount(2)
    await page.keyboard.press('Control+y')
    await expect(image).toHaveCount(1)
    await expect(strokes(page)).toHaveCount(0)
    await save(page, /behindDoc="1"/)

    await closeAndSaveVideo(launched, 'wordpad2-ink-picture-1')
    launched = await launch()
    page = await waitForPageWithUrl(launched.app, '://docs/')

    // reopened: still a picture; beside the text; then strokes again in the same place
    const saved = page.locator('.ProseMirror .doc-protected img')
    await expect(saved).toHaveCount(1)
    await page.locator('.ProseMirror p', { hasText: '첫 문단' }).click()
    // text covers the picture: the pick tool reaches it
    await tool(page, '그리기').click()
    await tool(page, '그림 고르기').click()
    const at = (await saved.boundingBox())!
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
    await tool(page, '그리기').click()
    await layout(page, '정사각형 · 그림 왼쪽에 배치')
    await save(page, /wrapSquare/)
    await page.screenshot({ path: screenshotPath('wordpad2-ink-square.png') })
    const square = (await saved.boundingBox())!
    // saving reads the file again, which drops the selection
    await saved.click()
    await tool(page, '그리기').click()
    await layout(page, '겹쳐 그리기')
    await expect(saved).toHaveCount(0)
    await expect(strokes(page)).toHaveCount(2)
    const again = (await picked(page).boundingBox())!
    expect(Math.abs(again.width - square.width)).toBeLessThan(3)
    // a save reads the strokes back; undo must not bring the picture beside them
    await page.keyboard.press('Control+s')
    await expect.poll(documentXml, { timeout: 20_000 }).not.toMatch(/wrapSquare/)
    await expect(strokes(page)).toHaveCount(2)
    await page.waitForTimeout(1000)
    await page.keyboard.press('Control+z')
    await expect(saved).toHaveCount(0)
    await expect(strokes(page)).toHaveCount(2)
    await tool(page, '그림 고르기').click()
    const last = (await strokes(page).first().boundingBox())!
    await page.mouse.click(last.x + last.width / 2, last.y + last.height / 2)
    await expect(picked(page)).toHaveCount(1)
    await page.keyboard.press('Delete')
    await expect(strokes(page)).toHaveCount(0)

    // a picture that was put in, not drawn, in a table cell: the same menu, without the strokes
    await tool(page, '선택').click()
    const cell = page.locator('.doc-table td').first()
    await cell.getByText('칸').click()
    await page.evaluate((base64) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const clipboardData = new DataTransfer()
      clipboardData.items.add(new File([bytes], 'dot.png', { type: 'image/png' }))
      document.activeElement!.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
      )
    }, PICTURE)
    await cell.locator('img.doc-inline-img').click()
    await tool(page, '그리기').click()
    await tool(page, '텍스트 줄 바꿈').click()
    const menu = page.locator('.layout-menu')
    await expect(menu.getByRole('button', { name: '위/아래', exact: true })).toBeVisible()
    await expect(menu.getByRole('button', { name: '겹쳐 그리기', exact: true })).toHaveCount(0)
    await menu.getByRole('button', { name: '위/아래', exact: true }).click()
    await save(page, /<w:tc>.*<wp:wrapTopAndBottom.*<\/w:tc>/s)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-ink-picture-2')
  }
})
