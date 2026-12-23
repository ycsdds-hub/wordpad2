// wordpad2 fork: a spreadsheet as a picture in Markdown, a manuscript chapter, HTML and the whiteboard,
// in the built app: put in, saved, opened again by a double click, changed, taken back with one undo.
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import JSZip from 'jszip'
import { workbookOf } from '../packages/electron-utils/src/sheet-picture'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'
import { closed, sheetWindow, start, type } from './sheet-window'

test.use({ actionTimeout: 15_000 })

const FIRST = /<v>1000<.*SUM\(A2:A3\)/
const SECOND = /<v>4000<.*SUM\(A2:A3\)/
const button = (page: Page) => page.getByRole('button', { name: '스프레드시트 넣기', exact: true })
const sheetIn = async (png: Uint8Array) =>
  (await JSZip.loadAsync(workbookOf(png)!)).file('xl/worksheets/sheet1.xml')!.async('string')

const fill = async (app: ElectronApplication, page: Page) => {
  await button(page).click()
  const { sheet, put } = await sheetWindow(app)
  await start(sheet)
  await type(sheet, ['Won', '1000', '2500', '=SUM(A2:A3)'])
  await put.click()
  await closed(sheet)
  await expect(page.getByText('시트 그림을 넣었습니다')).toBeVisible()
}
const change = async (app: ElectronApplication, picture: Locator) => {
  await picture.dblclick()
  const { sheet, put } = await sheetWindow(app)
  await start(sheet)
  await sheet.keyboard.press('ArrowDown')
  await type(sheet, ['4000'])
  await put.click()
  await closed(sheet)
}
/** the document names one picture file; its sheet */
const named = async (file: string, root = dirname(file)) => {
  const src = /assets\/[^)">|]+?\.png/.exec(await readFile(file, 'utf8'))![0]
  return { src, sheet: await sheetIn(await readFile(join(root, src))) }
}

/** what Markdown, a chapter and HTML share: the picture is a file beside the document */
async function inFile(
  app: ElectronApplication,
  page: Page,
  picture: Locator,
  file: string,
  shot: string,
  root?: string,
) {
  const text = () => readFile(file, 'utf8')
  // the editor skips a save that comes while the one before is still being written
  const saved = (check: () => Promise<void>) =>
    expect(async () => {
      await save(page)
      await page.waitForTimeout(500)
      await check()
    }).toPass({ timeout: 20_000 })
  await fill(app, page)
  await expect(picture).toHaveCount(1)
  await page.screenshot({ path: screenshotPath(shot) })
  await saved(async () => expect(await text()).toContain('assets/'))
  const first = await named(file, root)
  expect(first.sheet).toMatch(FIRST)

  const src = (await picture.getAttribute('src'))!
  await change(app, picture)
  await expect(picture).not.toHaveAttribute('src', src)
  await saved(async () => expect(await text()).not.toContain(first.src))
  expect((await named(file, root)).sheet).toMatch(SECOND)
  // undo after a save still finds the sheet before
  await page.keyboard.press('Control+z')
  await expect(picture).toHaveAttribute('src', src)
  await saved(async () => expect(await text()).toContain(first.src))
  expect((await named(file, root)).sheet).toMatch(FIRST)
}
// in the app the menu has this key; here a page inside the page would keep it
const save = async (page: Page) => {
  await page.evaluate(() => window.focus())
  await page.keyboard.press('Control+s')
}
const launch = (videoDir: string, openFile?: string) =>
  launchShell({ onboardingSeen: true, lang: 'ko', videoDir, ...(openFile ? { openFile } : {}) })

test('Markdown: a spreadsheet stands as its picture and opens again', async () => {
  test.setTimeout(200_000)
  const file = join(await mkdtemp(join(tmpdir(), 'wp2-sheet-md-')), 'a.md')
  await writeFile(file, '# 예산\n\n끝 문단\n')
  const launched = await launch('wp2-sheet-md', file)
  try {
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    const editor = page.locator('.doc-editor')
    await editor.getByText('끝 문단').click()
    await inFile(
      launched.app,
      page,
      editor.locator('img[src^="md-asset"]'),
      file,
      'wordpad2-sheet-md',
    )
    expect(await readFile(file, 'utf8')).toMatch(/끝 문단\n\n<img src="assets\//)
  } finally {
    await closeAndSaveVideo(launched, 'wp2-sheet-md')
  }
})

test('Manuscript: a spreadsheet is kept in the manuscript', async () => {
  test.setTimeout(200_000)
  const root = await mkdtemp(join(tmpdir(), 'wp2-sheet-ms-'))
  const file = join(root, 'scenes', 'a1.md')
  await mkdir(join(root, 'scenes'))
  await writeFile(file, '첫 문단\n')
  const tree = [{ kind: 'scene', title: '1장', file: 'scenes/a1.md', id: 'a1' }]
  await writeFile(
    join(root, 'wordpad.json'),
    JSON.stringify({ format: 'wordpad/1', title: '시험', tree }),
  )
  const other = join(await mkdtemp(join(tmpdir(), 'wp2-sheet-ms0-')), 'start.md')
  await writeFile(other, '# 시작\n')
  const launched = await launch('wp2-sheet-ms', other)
  try {
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    const editor = page.locator('.doc-editor')
    await expect(editor.locator('h1')).toHaveText('시작')
    await launched.app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    }, root)
    const toggle = page.getByRole('button', { name: '원고', exact: true })
    if (!(await toggle.isVisible())) await page.getByRole('button', { name: '더 보기' }).click()
    await toggle.click()
    await page.locator('.wp-ms').getByRole('button', { name: '원고 폴더 열기' }).click()
    await editor.getByText('첫 문단').click()
    await inFile(
      launched.app,
      page,
      editor.locator('img[src^="md-asset"]'),
      file,
      'wordpad2-sheet-ms',
      root,
    )
    const { src } = await named(file, root)
    expect(await readFile(join(root, 'assets.json'), 'utf8')).toContain(src)
    expect(await readFile(file, 'utf8')).toMatch(/!\[스프레드시트 넣기\|\d+\]\(assets\//)
  } finally {
    await closeAndSaveVideo(launched, 'wp2-sheet-ms')
  }
})

test('HTML: a spreadsheet stands as its picture and opens again', async () => {
  test.setTimeout(200_000)
  const file = join(await mkdtemp(join(tmpdir(), 'wp2-sheet-html-')), 'a.html')
  await writeFile(
    file,
    '<!doctype html>\n<html>\n<body>\n<p>예산</p>\n<p>끝</p>\n</body>\n</html>\n',
  )
  const launched = await launch('wp2-sheet-html', file)
  try {
    const page = await waitForPageWithUrl(launched.app, '://html/')
    const frame = page.frameLocator('.preview-frame')
    await frame.getByText('예산').click()
    await inFile(launched.app, page, frame.locator('img'), file, 'wordpad2-sheet-html')
    expect(await readFile(file, 'utf8')).toMatch(/<p>예산<\/p>\s*<img/)
  } finally {
    await closeAndSaveVideo(launched, 'wp2-sheet-html')
  }
})

test('Whiteboard: a spreadsheet stands as its picture and opens again', async () => {
  test.setTimeout(200_000)
  const launched = await launch('wp2-sheet-wb')
  try {
    await launched.page.locator('.quick-card[data-tip=".whiteboard"]').click()
    const page = await waitForPageWithUrl(launched.app, '://whiteboard/')
    const picture = page.locator('[data-object-kind="image"]')
    const shown = async () => {
      const href = await picture
        .locator('image, img')
        .first()
        .evaluate((el) => el.getAttribute('href') ?? el.getAttribute('src') ?? '')
      return sheetIn(Buffer.from(href.split(',')[1]!, 'base64'))
    }
    await fill(launched.app, page)
    await expect(picture).toHaveCount(1)
    await page.screenshot({ path: screenshotPath('wordpad2-sheet-wb') })
    expect(await shown()).toMatch(FIRST)
    await change(launched.app, picture)
    await expect.poll(shown).toMatch(SECOND)
    await expect(picture).toHaveCount(1)
    await page.keyboard.press('Control+z')
    await expect.poll(shown).toMatch(FIRST)
  } finally {
    await closeAndSaveVideo(launched, 'wp2-sheet-wb')
  }
})
