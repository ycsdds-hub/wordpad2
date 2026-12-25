// wordpad2 fork: a picture put into a table cell of a Word document, from the ribbon and from the
// clipboard, in the built app: the table stays whole, and the pictures are there after reopening.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import JSZip from 'jszip'
import { buildDocx, TINY_PNG_BASE64 } from '../packages/docx-engine/tests/helpers/build-docx'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

test.use({ actionTimeout: 15_000 })

const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`
const cell = (text: string) =>
  `<w:tc><w:tcPr><w:tcW w:w="4000" w:type="dxa"/></w:tcPr>${p(text)}</w:tc>`
const TABLE =
  '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr>' +
  '<w:tblGrid><w:gridCol w:w="4000"/><w:gridCol w:w="4000"/></w:tblGrid>' +
  `<w:tr>${cell('왼쪽')}${cell('오른쪽')}</w:tr></w:tbl>`

test('pictures in Word table cells are saved and opened again', async () => {
  test.setTimeout(150_000)
  const root = await mkdtemp(join(tmpdir(), 'wordpad2-cell-picture-'))
  const file = process.env.WORDPAD2_CELL_DOCX ?? join(root, 'cell.docx')
  const png = join(root, 'dot.png')
  await writeFile(png, Buffer.from(TINY_PNG_BASE64, 'base64'))
  await writeFile(file, await buildDocx({ bodyXml: p('앞') + TABLE + p('뒤') }))
  const launch = () =>
    launchShell({
      onboardingSeen: true,
      lang: 'ko',
      videoDir: 'wordpad2-cell-picture',
      openFile: file,
    })
  const drawings = async () => {
    const zip = await JSZip.loadAsync(await readFile(file))
    const xml = await zip.file('word/document.xml')!.async('string')
    return (xml.match(/<w:tc>.*?<\/w:tc>/gs) ?? []).map((tc) => tc.split('<w:drawing').length - 1)
  }

  let launched = await launch()
  try {
    await launched.app.evaluate(({ dialog }, picked) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] })
    }, png)
    const page = await waitForPageWithUrl(launched.app, '://docs/')
    const cells = page.locator('.doc-page .doc-table td')
    await cells.nth(0).getByText('왼쪽').click()
    await page.getByRole('button', { name: '삽입', exact: true }).click()
    await page.getByRole('button', { name: '그림', exact: true }).click()
    await expect(cells.nth(0).locator('img')).toHaveCount(1)

    await cells.nth(1).getByText('오른쪽').click()
    await page.evaluate((base64) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const clipboardData = new DataTransfer()
      clipboardData.items.add(new File([bytes], 'dot.png', { type: 'image/png' }))
      document.activeElement!.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
      )
    }, TINY_PNG_BASE64)
    await expect(cells.nth(1).locator('img')).toHaveCount(1)
    await expect(page.locator('.doc-page .doc-table')).toHaveCount(1)
    await page.screenshot({ path: screenshotPath('wordpad2-cell-picture') })
    await page.keyboard.press('Control+s')
    await expect.poll(drawings).toEqual([1, 1])
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-cell-picture-1')
  }

  launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://docs/')
    const cells = page.locator('.doc-page .doc-table td')
    await expect(cells).toHaveCount(2)
    for (const i of [0, 1]) {
      const image = cells.nth(i).locator('img')
      await expect(image).toHaveCount(1)
      await expect
        .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0)
    }
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-cell-picture-2')
  }
})
