// wordpad2 fork: the calculation table (계산표) in the built app: put in, saved, opened again,
// changed, and opened after the text's table was edited by hand.
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import JSZip from 'jszip'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

test.use({ actionTimeout: 15_000 })

const win = (page: Page) => page.getByRole('dialog', { name: '계산표' })
const doneButton = (page: Page) => win(page).getByRole('button', { name: '문서에 넣기' })

/** types down a column or along a row the way a person does, from the selected cell */
async function typeCells(page: Page, cells: string[], key: 'Enter' | 'Tab') {
  for (const cell of cells) {
    await page.keyboard.type(cell)
    await page.keyboard.press(key)
  }
}

test('a calculation table is put in, kept in the file and changed again', async () => {
  test.setTimeout(180_000)
  const root = await mkdtemp(join(tmpdir(), 'wordpad2-calc-e2e-'))
  const file = join(root, 'calc.md')
  await writeFile(file, '# 예산\n\n끝 문단\n')
  const launch = () =>
    launchShell({ onboardingSeen: true, lang: 'ko', videoDir: 'wordpad2-calc', openFile: file })

  let launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    const editor = page.locator('.doc-editor')
    await editor.getByText('끝 문단').click()

    const started = Date.now()
    await page.getByRole('button', { name: '계산표', exact: true }).click()
    await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
    console.log(`[calc] first opening: ${Date.now() - started} ms`)

    await typeCells(page, ['값', '1000', '2500'], 'Enter')
    // the last formula is still being typed when the button is pressed
    await page.keyboard.type('=SUM(A2:A3)')
    await page.screenshot({ path: screenshotPath('wordpad2-calc-window') })
    await doneButton(page).click()
    await expect(win(page)).toBeHidden()
    const table = editor.locator('table')
    await expect(table.locator('td')).toHaveText(['1000', '2500', '3500'])
    await page.keyboard.press('Control+s')
    await expect.poll(() => readFile(file, 'utf8')).toContain('| 3500 |')
    const saved = await readFile(file, 'utf8')
    expect(saved).toContain('=SUM(A2:A3)')
    expect(saved.startsWith('# 예산\n\n끝 문단\n\n<!-- wp-calc ')).toBe(true)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-1')
  }

  launched = await launch()
  try {
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    const editor = page.locator('.doc-editor')
    const cells = editor.locator('table td')
    await expect(cells).toHaveText(['1000', '2500', '3500'])

    // a double click opens it with its formula; a new value changes the sum
    await cells.nth(0).dblclick()
    await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
    await page.keyboard.press('ArrowDown')
    await page.keyboard.type('4000')
    await page.keyboard.press('Enter')
    await doneButton(page).click()
    await expect(cells).toHaveText(['4000', '2500', '6500'])

    // giving up leaves the text alone
    await cells.nth(0).dblclick()
    await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
    await page.keyboard.type('버릴 값')
    await page.keyboard.press('Enter')
    await win(page).getByRole('button', { name: '취소' }).click()
    await expect(win(page)).toBeHidden()
    await expect(cells).toHaveText(['4000', '2500', '6500'])

    // a formula typed over in the text: said so, and the way back is offered
    await cells.nth(2).click()
    await page.keyboard.press('End')
    await page.keyboard.type('9')
    await expect(cells.nth(2)).toHaveText('65009')
    await cells.nth(0).dblclick()
    await expect(win(page).getByRole('alert')).toContainText('A4')
    await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
    await win(page).getByRole('button', { name: '원래 계산표로 열기' }).click()
    await expect(win(page).getByRole('alert')).toBeHidden()
    await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
    await doneButton(page).click()
    await expect(cells).toHaveText(['4000', '2500', '6500'])
    await page.keyboard.press('Control+s')
    await expect.poll(() => readFile(file, 'utf8')).toContain('| 6500 |')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-2')
  }
})

test('a calculation table in a manuscript chapter, with number formats, exported to Word', async () => {
  test.setTimeout(120_000)
  const root = await mkdtemp(join(tmpdir(), 'wordpad2-calc-ms-e2e-'))
  await mkdir(join(root, 'scenes'))
  const chapter = join(root, 'scenes', 'a.md')
  await writeFile(chapter, '첫 문장\n')
  await writeFile(
    join(root, 'wordpad.json'),
    JSON.stringify({
      format: 'wordpad/1',
      title: '시험',
      tree: [{ kind: 'scene', id: 'a', title: '하나', file: 'scenes/a.md' }],
    }),
  )
  const start = join(root, 'start.md')
  await writeFile(start, '# 시작\n')
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    videoDir: 'wordpad2-calc-ms',
    openFile: start,
  })
  try {
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))
    await launched.app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
      dialog.showSaveDialog = (async () => ({
        canceled: false,
        filePath: `${dir}/out.docx`,
      })) as never
    }, root)
    const toggle = page.getByRole('button', { name: '원고', exact: true })
    if (!(await toggle.isVisible())) await page.getByRole('button', { name: '더 보기' }).click()
    await toggle.click()
    const pane = page.locator('.wp-ms')
    await pane.getByRole('button', { name: '원고 폴더 열기' }).click()
    const editor = page.locator('.doc-editor')
    await expect(editor).toContainText('첫 문장')
    await editor.locator('p').first().click()

    // from the slash menu
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/계산표')
    await page.keyboard.press('Enter')
    await expect(doneButton(page)).toBeEnabled({ timeout: 30_000 })
    await typeCells(page, ['항목', '연필', "'007", '합계'], 'Enter')
    await page.keyboard.press('ArrowRight')
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp')
    await typeCells(page, ['금액', '1200', '34%', '=B2*2'], 'Enter')
    await page.keyboard.press('ArrowUp')
    await win(page).getByLabel('숫자 형식').selectOption({ label: '1,234' })
    await doneButton(page).click()
    const cells = editor.locator('table td')
    await expect(cells).toHaveText(['연필', '1200', '007', '34%', '합계', '2,400'])

    // the chapter saves itself, and undo takes the whole table out
    await expect.poll(() => readFile(chapter, 'utf8'), { timeout: 20_000 }).toContain('| 2,400 |')
    await page.keyboard.press('Control+z')
    await expect(editor.locator('table')).toHaveCount(0)
    await page.keyboard.press('Control+y')
    await expect(cells).toHaveCount(6)

    await pane.getByRole('button', { name: '원고 내보내기' }).click()
    const dialog = page.getByRole('dialog', { name: '원고 내보내기' })
    await dialog.getByRole('radio', { name: /Word/ }).check()
    await dialog.getByRole('button', { name: '내보내기', exact: true }).click()
    const docx = join(root, 'out.docx')
    await expect
      .poll(
        () =>
          readFile(docx).then(
            (b) => b.length,
            () => 0,
          ),
        { timeout: 60_000 },
      )
      .toBeGreaterThan(0)
    const zip = await JSZip.loadAsync(await readFile(docx))
    const xml = await zip.file('word/document.xml')!.async('string')
    expect(xml).toContain('2,400')
    expect(xml).not.toContain('B2*2')
    expect(errors).toEqual([])
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-calc-ms')
  }
})
