// wordpad2 fork: the chapter's text tools, formatting codes, find in all chapters, replace sets,
// focus mode and making the manuscript fit a number of pages, in the built app.
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

test.use({ actionTimeout: 15_000 })

test('text tools, codes, all-chapter replace, focus mode and page fitting', async () => {
  test.setTimeout(120_000)
  const root = await mkdtemp(join(tmpdir(), 'wordpad2-tools-e2e-'))
  await mkdir(join(root, 'scenes'))
  const scene = (id: string, title: string) => ({
    kind: 'scene',
    id,
    title,
    file: `scenes/${id}.md`,
  })
  await writeFile(
    join(root, 'wordpad.json'),
    JSON.stringify({
      format: 'wordpad/1',
      title: '시험',
      tree: [scene('a', '하나'), scene('b', '둘')],
    }),
  )
  const file = (id: string) => join(root, 'scenes', `${id}.md`)
  const filler = Array.from({ length: 60 }, (_, i) => `${i} ` + '긴 문단의 글입니다. '.repeat(12))
  await writeFile(file('a'), 'hello **굵은** 철수\n\n- 다\n- 가\n- 나\n')
  await writeFile(file('b'), `* 별표 목록\n\n철수와 철수\n\n${filler.join('\n\n')}\n`)
  const start = join(root, 'start.md')
  await writeFile(start, '# 시작\n')
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    videoDir: 'wordpad2-tools',
    openFile: start,
  })
  try {
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    await launched.app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    }, root)
    const toggle = page.getByRole('button', { name: '원고', exact: true })
    if (!(await toggle.isVisible())) await page.getByRole('button', { name: '더 보기' }).click()
    await toggle.click()
    const pane = page.locator('.wp-ms')
    await pane.getByRole('button', { name: '원고 폴더 열기' }).click()
    const editor = page.locator('.doc-editor')
    await expect(editor).toContainText('hello')
    const first = editor.locator('p').first()

    // case: the menu, then the key goes on
    await first.dblclick({ position: { x: 10, y: 10 } })
    await page.getByRole('button', { name: '글 도구' }).click()
    const menu = page.locator('#wp-text-tools')
    await expect(menu).toBeVisible()
    await page.screenshot({ path: screenshotPath('wordpad2-text-tools') })
    await menu.getByRole('button', { name: '대문자 (ABC)', exact: true }).click()
    await expect(first).toContainText('HELLO')
    await expect(menu).toBeHidden()
    await page.keyboard.press('Control+Shift+K')
    await expect(first).toContainText('Hello')

    // the brush: bold from the second word onto the first
    await first.locator('strong').dblclick()
    await page.getByRole('button', { name: '글 도구' }).click()
    await menu.getByRole('button', { name: /^브러시/ }).click()
    await first.dblclick({ position: { x: 10, y: 10 } })
    await expect(first.locator('strong').first()).toContainText('Hello')
    await expect(page.getByRole('button', { name: '글 도구' })).toBeVisible()

    // codes: a click takes the bold off
    await page.keyboard.press('Alt+F3')
    const codes = page.getByRole('region', { name: '서식 코드' })
    await expect(codes).toBeVisible()
    await page.screenshot({ path: screenshotPath('wordpad2-codes') })
    await codes.getByRole('button', { name: /굵게/ }).first().click()
    await expect(first.locator('strong')).toHaveCount(0)
    await page.keyboard.press('Alt+F3')
    await expect(codes).toBeHidden()

    // sort the list around the cursor
    await editor.locator('li').first().click()
    await page.getByRole('button', { name: '글 도구' }).click()
    await menu.getByRole('button', { name: '가나다순' }).click()
    await expect(editor.locator('li')).toHaveText(['가', '나', '다'])

    // find and replace in all chapters
    await page.keyboard.press('Control+Shift+F')
    await pane.getByLabel('찾을 말').fill('철수')
    await pane.getByLabel('바꿀 말').fill('영희')
    await page.keyboard.press('Enter')
    await expect(pane.getByRole('status')).toContainText('3개 찾았습니다')
    await pane.getByText('묶음', { exact: false }).last().scrollIntoViewIfNeeded()
    await pane.locator('summary').click()
    await pane.getByRole('button', { name: '묶음에 더하기' }).click()
    await expect
      .poll(
        async () =>
          JSON.parse(await readFile(join(root, 'tools.json'), 'utf8').catch(() => '{}')).macros
            ?.length,
      )
      .toBe(1)
    await page.screenshot({ path: screenshotPath('wordpad2-find-all') })
    await pane.getByRole('button', { name: '모든 장에 실행' }).click()
    await expect(pane.getByRole('status')).toContainText('장 2개에서 3개를 바꿨습니다')
    await expect(first).toContainText('영희')
    const b = await readFile(file('b'), 'utf8')
    expect(b.startsWith('* 별표 목록\n\n영희와 영희\n\n0 긴')).toBe(true)
    expect(await readFile(join(root, 'snapshots', 'b.json'), 'utf8')).toContain('철수와 철수')
    // a result opens its chapter at the words
    await pane.getByLabel('찾을 말').fill('영희')
    await page.keyboard.press('Enter')
    await pane.getByRole('region', { name: '둘' }).locator('.wp-find-hit button').nth(2).click()
    await expect(editor).toContainText('별표 목록')
    await expect.poll(() => page.evaluate(() => String(getSelection()))).toBe('영희')
    await pane.getByRole('button', { name: /목차/ }).first().click()

    // help
    await editor.locator('p').first().click()
    await page.keyboard.press('F1')
    const help = page.getByRole('dialog', { name: '원고 도움말' })
    await expect(help).toContainText('Ctrl+Shift+F')
    await page.screenshot({ path: screenshotPath('wordpad2-help') })
    await page.keyboard.press('Escape')
    await expect(help).toBeHidden()

    // focus mode
    await editor.locator('p').first().click()
    await page.keyboard.press('F11')
    await expect(pane).toBeHidden()
    await expect(page.locator('.ribbon')).toBeHidden()
    await page.keyboard.type('X')
    await expect(editor).toContainText('X')
    await page.keyboard.press('Control+z')
    await page.getByRole('button', { name: '집중 모드 끝 (F11)' }).click()
    await expect(pane).toBeVisible()

    // make it fit
    await pane.getByRole('button', { name: '원고 내보내기' }).click()
    const dialog = page.getByRole('dialog', { name: '원고 내보내기' })
    const font = dialog.getByLabel(/글자 크기/).first()
    const was = Number(await font.inputValue())
    await dialog.getByLabel('쪽 수', { exact: true }).fill('4')
    await dialog.getByRole('button', { name: '맞추기', exact: true }).click()
    await expect(dialog.getByRole('status')).toContainText('이제', { timeout: 60_000 })
    const pages = Number(/(\d+)쪽/.exec(await dialog.getByRole('status').innerText())![1])
    expect(pages).toBeLessThanOrEqual(4)
    expect(pages).toBeGreaterThanOrEqual(3)
    expect(Number(await font.inputValue())).toBeLessThan(was)
    // no 1.4500000000000002
    for (const box of await dialog.locator('input[type="number"]').all())
      expect((await box.inputValue()).length).toBeLessThan(6)
    await page.screenshot({ path: screenshotPath('wordpad2-fit') })
    await dialog.getByLabel('쪽 수', { exact: true }).fill('1')
    await dialog.getByRole('button', { name: '맞추기', exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('줄일 수 없습니다', { timeout: 30_000 })
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-tools')
  }
})
