// wordpad2 fork: Korean typing in a manuscript chapter. Text composed letter by letter, as the
// Windows IME sends it (CDP Input.imeSetComposition), through the places where an editor tends to
// break it: a save in the middle, a picture beside it, Enter, Tab, another chapter opened.
import { spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import { launchShell, closeAndSaveVideo, screenshotPath, waitForPageWithUrl } from './helpers'

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGP4z8DAwPAfgv8zAAAd8QP9viLjhgAAAABJRU5ErkJggg=='

const CHAPTERS: Record<string, string> = {
  저장: '처음.\n',
  엔터: '처음.\n',
  그림: '![그림|40|with-text](assets/pic.png)\n\n&nbsp;\n\n![그림|40|with-text](assets/pic2.png)\n',
  목록: '- 하나\n- 둘\n',
  고르기: '지울 글.\n',
  옮기기: '처음.\n',
  다른장: '다른 장.\n',
  되돌리기: '처음.\n',
}
const fileOf = (title: string) => `scenes/${title}.md`

async function manuscript(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'wordpad2-ime-e2e-'))
  await mkdir(join(dir, 'scenes'))
  await mkdir(join(dir, 'assets'))
  for (const f of ['pic.png', 'pic2.png'])
    await writeFile(join(dir, 'assets', f), Buffer.from(PNG, 'base64'))
  const tree = await Promise.all(
    Object.entries(CHAPTERS).map(async ([title, text], i) => {
      await writeFile(join(dir, fileOf(title)), text)
      return { kind: 'scene', id: `c${i}`, title, file: fileOf(title) }
    }),
  )
  await writeFile(
    join(dir, 'wordpad.json'),
    JSON.stringify({ format: 'wordpad/1', title: '한글 시험', tree }, null, 2),
  )
  return dir
}

/** a syllable as the IME builds it up: 한 = ㅎ, 하, 한 */
function steps(syllable: string): string[] {
  const code = syllable.charCodeAt(0) - 0xac00
  if (code < 0 || code > 11171) return [syllable]
  const lead = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor(code / 588)]!
  const open = String.fromCharCode(0xac00 + code - (code % 28))
  return code % 28 ? [lead, open, syllable] : [lead, open]
}

async function korean(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  /** what is being composed now, not yet settled */
  const compose = async (text: string) => {
    for (const s of steps(text)) {
      await cdp.send('Input.imeSetComposition', {
        text: s,
        selectionStart: s.length,
        selectionEnd: s.length,
      })
      await page.waitForTimeout(30)
    }
  }
  const commit = async (text: string) => {
    await cdp.send('Input.insertText', { text })
    await page.waitForTimeout(30)
  }
  const type = async (text: string) => {
    for (const ch of text) {
      if (ch === ' ') await page.keyboard.press('Space')
      else {
        await compose(ch)
        await commit(ch)
      }
    }
  }
  return { compose, commit, type }
}

/** the app with the manuscript open in the pane */
async function openManuscript(root: string) {
  const start = join(root, 'start.md')
  await writeFile(start, '# 시작\n')
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    recordVideo: false,
    videoDir: 'wordpad2-ime',
    openFile: start,
  })
  const page = await waitForPageWithUrl(launched.app, '://markdown/')
  await launched.app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
  }, root)
  const toggle = page.getByRole('button', { name: '원고', exact: true })
  if (!(await toggle.isVisible())) await page.getByRole('button', { name: '더 보기' }).click()
  await toggle.click()
  const pane = page.locator('.wp-ms')
  await pane.getByRole('button', { name: '원고 폴더 열기' }).click()
  const tree = pane.getByRole('tree')
  const editor = page.locator('.doc-editor')
  const file = (title: string) => readFile(join(root, fileOf(title)), 'utf8')
  const saved = (title: string) => expect.poll(() => file(title), { timeout: 10_000 })
  const open = async (title: string) => {
    await tree.getByRole('button', { name: title, exact: true }).click()
    await expect(tree.locator('[aria-current="page"]')).toHaveText(title)
  }
  const end = async () => {
    await editor.click()
    await page.keyboard.press('Control+End')
  }
  return { launched, page, editor, file, saved, open, end }
}

// Run it with no other e2e beside it: a window that loses the focus ends the composition, and the
// imitation then commits the syllable a second time.
test('Korean composition in a chapter: nothing lost, doubled or moved', async () => {
  test.setTimeout(180_000)
  const { launched, page, editor, file, saved, open, end } = await openManuscript(
    await manuscript(),
  )
  try {
    const ko = await korean(page)
    await test.step('a pause in the middle of a syllable: it is saved, and goes on composing', async () => {
      await open('저장')
      await end()
      await ko.type('한글')
      await ko.compose('입')
      await saved('저장').toBe('처음.한글입\n')
      await page.waitForTimeout(1000)
      await ko.commit('입')
      await ko.type('력 끝')
      await saved('저장').toBe('처음.한글입력 끝\n')
    })

    await test.step('Enter right after a syllable makes one new paragraph', async () => {
      await open('엔터')
      await end()
      await ko.type('가나')
      await page.keyboard.press('Enter')
      await ko.type('다라')
      await saved('엔터').toBe('처음.가나\n\n다라\n')
    })

    await test.step('beside a picture and between two pictures', async () => {
      await open('그림')
      await end()
      await ko.type('뒤글')
      await saved('그림').toContain('(assets/pic2.png)뒤글')
      await editor.locator('p').nth(1).click()
      await ko.type('사이')
      await saved('그림').toMatch(
        /^!\[그림\|40\|with-text\]\(assets\/pic\.png\)\n+사이\n+!\[그림\|40\|with-text\]\(assets\/pic2\.png\)뒤글\n$/,
      )
      await editor.locator('img[src*="pic.png"]').click()
      await page.keyboard.press('ArrowRight')
      await page.waitForTimeout(100)
      await ko.type('옆')
      await saved('그림').toContain('(assets/pic.png)옆')
    })

    await test.step('composing over selected text replaces it once', async () => {
      await open('고르기')
      await editor.click()
      await page.keyboard.press('Control+Home')
      await page.keyboard.press('Shift+End')
      await page.waitForTimeout(100)
      await ko.type('새글')
      await saved('고르기').toBe('새글\n')
    })

    await test.step('another chapter opened in the middle of a syllable', async () => {
      await open('옮기기')
      await end()
      await ko.type('마지')
      await ko.compose('막')
      await open('다른장')
      await saved('옮기기').toBe('처음.마지막\n')
      await expect(editor).toHaveText('다른 장.')
      await end()
      await ko.type('이어')
      await saved('다른장').toBe('다른 장.이어\n')
      expect(await file('옮기기')).toBe('처음.마지막\n')
    })

    await test.step('undo and redo after composing', async () => {
      await open('되돌리기')
      await end()
      await ko.type('가나다')
      await page.keyboard.press('Control+z')
      await expect.soft(editor).toHaveText('처음.')
      await page.keyboard.press('Control+y')
      await expect.soft(editor).toHaveText('처음.가나다')
    })
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-ime')
  }
})

test('Tab stays in the text, and a double click renames a chapter that was not open', async () => {
  test.setTimeout(120_000)
  const { launched, page, editor, saved, open } = await openManuscript(await manuscript())
  try {
    await test.step('a leading tab is saved so that it is a paragraph again', async () => {
      await open('엔터')
      await editor.click()
      await page.keyboard.press('Control+Home')
      await page.waitForTimeout(100)
      await page.keyboard.press('Tab')
      await expect(editor).toBeFocused()
      await saved('엔터').toBe('&#9;처음.\n')
      await open('다른장')
      await open('엔터')
      await expect(editor.locator('pre')).toHaveCount(0)
      expect(await editor.locator('p').first().textContent()).toBe('\t처음.')
    })
    await test.step('the name box stays while the chapter opens', async () => {
      const pane = page.locator('.wp-ms')
      await pane.getByRole('button', { name: '저장', exact: true }).dblclick()
      const name = pane.locator('.wp-ms-rename')
      await expect(editor).toHaveText('처음.')
      await page.waitForTimeout(500)
      await expect(name).toBeFocused()
      await page.keyboard.type('새 이름')
      await page.keyboard.press('Enter')
      await expect(pane.locator('[aria-current="page"]')).toHaveText('새 이름')
    })
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-tab-rename')
  }
})

test('snippets and autocorrect: set in the window, used in a chapter, kept', async () => {
  test.setTimeout(120_000)
  const root = await manuscript()
  const macros = [{ id: 'm1', name: '묶음', steps: [] }]
  await writeFile(
    join(root, 'tools.json'),
    JSON.stringify({
      format: 'wordpad-tools/1',
      snippets: [{ trigger: ';옛', text: '옛 글' }],
      macros,
    }),
  )
  const { launched, page, editor, saved, open, end } = await openManuscript(root)
  const tools = page.getByRole('dialog', { name: '상용구·자동 고침' })
  const openTools = async () => {
    await page.locator('.wp-ms').getByRole('button', { name: '상용구·자동 고침' }).click()
    await expect(tools).toBeVisible()
  }
  try {
    const ko = await korean(page)
    await test.step('Tab is a tab at first; the window turns snippets on', async () => {
      await openTools()
      await expect(tools.getByLabel('줄임말 1')).toHaveValue(';옛')
      await tools.getByLabel('Tab으로 상용구 펼치기').check()
      await tools.getByRole('button', { name: '상용구 넣기' }).click()
      await tools.getByLabel('줄임말 2').fill(';주')
      await tools.getByLabel('바뀔 글 2').fill('주인공 <김하늘>')
      // left in the boxes without pressing 넣기: 저장 takes it too
      await tools.getByLabel('틀린 말').fill('안되')
      await tools.getByLabel('고친 말').fill('안 돼')
      await page.screenshot({ path: screenshotPath('wordpad2-writing-tools') })
      await tools.getByRole('button', { name: '저장' }).click()
      await expect(tools).toBeHidden()
      // the pane's buttons stay on one line
      const row = page.locator('.wp-ms-tools')
      expect(await row.evaluate((el) => [el.clientWidth, el.clientHeight])).toEqual([
        expect.any(Number),
        24,
      ])
      expect(JSON.parse(await readFile(join(root, 'tools.json'), 'utf8'))).toEqual({
        format: 'wordpad-tools/1',
        snippets: [
          { trigger: ';옛', text: '옛 글' },
          { trigger: ';주', text: '주인공 <김하늘>' },
        ],
        macros,
      })
    })
    await test.step('a snippet and two corrections in a chapter', async () => {
      await open('엔터')
      await end()
      await page.waitForTimeout(150)
      await page.keyboard.type(' ;')
      await ko.type('주')
      await page.keyboard.press('Tab')
      await expect(editor).toHaveText('처음. 주인공 <김하늘>')
      await ko.type(' 몇일 안되 ')
      await expect(editor).toHaveText('처음. 주인공 <김하늘> 며칠 안 돼 ')
      await page.keyboard.press('Control+z')
      await expect(editor).toHaveText('처음. 주인공 <김하늘> 며칠 안되 ')
      await saved('엔터').toContain('며칠 안되')
    })
    await test.step('Escape leaves everything as it was', async () => {
      await openTools()
      await expect(tools.getByLabel('Tab으로 상용구 펼치기')).toBeChecked()
      await tools.getByRole('button', { name: '상용구 1 빼기' }).click()
      await page.keyboard.press('Escape')
      await expect(tools).toBeHidden()
      expect(await readFile(join(root, 'tools.json'), 'utf8')).toContain(';옛')
    })
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-writing-tools')
  }
})

test('spelling: a wrong word is underlined, put right, or kept as mine', async () => {
  test.setTimeout(120_000)
  const root = await manuscript()
  await writeFile(join(root, fileOf('엔터')), '몇일 뒤 김하늘은 왔다. 김하늘에게 물었다.\n')
  const { launched, page, editor, saved, open } = await openManuscript(root)
  try {
    // a new profile: the browser engine downloads its Korean dictionary first
    const ready = () =>
      page.evaluate(() => (window as any).wordpad2Manuscript.misspelled(['몇일'])[0] as boolean)
    const there = await expect
      .poll(ready, { timeout: 40_000 })
      .toBe(true)
      .then(() => true)
      .catch(() => false)
    test.skip(!there, 'the Korean dictionary could not be downloaded')
    await open('엔터')
    const wrong = editor.locator('.wp-spell')
    const menu = page.getByRole('menu', { name: '맞춤법' })
    await expect(wrong).toHaveText(['몇일', '김하늘은', '김하늘에게'])
    await expect(editor).toHaveAttribute('spellcheck', 'false')
    await wrong.first().click({ button: 'right' })
    await expect(menu).toBeVisible()
    await page.screenshot({ path: screenshotPath('wordpad2-spelling') })
    await menu.getByRole('menuitem', { name: '며칠', exact: true }).click()
    await saved('엔터').toBe('며칠 뒤 김하늘은 왔다. 김하늘에게 물었다.\n')
    await page.locator('.wp-ms').getByRole('button', { name: '상용구·자동 고침' }).click()
    const tools = page.getByRole('dialog', { name: '상용구·자동 고침' })
    await tools.getByLabel('내 사전 (맞춤법)').fill('김하늘')
    await tools.getByRole('button', { name: '저장' }).click()
    await expect(wrong).toHaveCount(0)
    // typing makes new ones
    await editor.click()
    await page.keyboard.press('Control+End')
    await page.waitForTimeout(150)
    const ko = await korean(page)
    await ko.type(' 역활 ')
    await page.keyboard.press('Control+z')
    await ko.type(' 설겆이을 ')
    await expect(wrong.last()).toHaveText('설겆이을')
    await wrong.last().click({ button: 'right' })
    await menu.getByRole('menuitem', { name: '이번만 무시' }).click()
    await expect(editor.locator('.wp-spell', { hasText: '설겆이을' })).toHaveCount(0)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-spelling')
  }
})

test('tracked changes: typed Korean and deletions are marked, then settled', async () => {
  test.setTimeout(90_000)
  const root = await manuscript()
  await writeFile(join(root, fileOf('엔터')), '나는 <del>어제 </del><ins>오늘 </ins>갔다\n')
  await writeFile(join(root, fileOf('다른장')), '옛 글\n')
  const { launched, page, editor, saved, open } = await openManuscript(root)
  try {
    const bar = page.getByRole('toolbar', { name: '변경 추적' })
    await open('다른장')
    await expect(bar).toHaveCount(0)
    await editor.click()
    await page.keyboard.press('Control+Shift+E')
    await expect(bar).toContainText('변경 0곳')
    // over a selection, then at the end
    await page.keyboard.press('Control+Home')
    await page.keyboard.press('Shift+ArrowRight')
    await page.waitForTimeout(150)
    const ko = await korean(page)
    await ko.type('새로운')
    await saved('다른장').toBe('<del>옛</del><ins>새로운</ins> 글\n')
    await page.keyboard.press('Control+End')
    await page.waitForTimeout(150)
    await page.keyboard.press('Backspace')
    await saved('다른장').toBe('<del>옛</del><ins>새로운</ins> <del>글</del>\n')
    await expect(bar).toContainText('변경 3곳')
    await page.screenshot({ path: screenshotPath('wordpad2-track-changes') })
    await page.keyboard.press('Control+Home')
    await bar.getByRole('button', { name: '거절하기', exact: true }).click()
    await saved('다른장').toBe('옛<ins>새로운</ins> <del>글</del>\n')
    await bar.getByRole('button', { name: '모두 받아들이기' }).click()
    await saved('다른장').toMatch(/^옛새로운\s*$/)
    // marks an earlier app left show with tracking off too
    await page.locator('.wp-ms').getByRole('button', { name: '변경 추적' }).click()
    await expect(bar).toHaveCount(0)
    await open('엔터')
    await expect(bar).toContainText('변경 2곳')
    await bar.getByRole('button', { name: '모두 거절하기' }).click()
    await saved('엔터').toBe('나는 어제 갔다\n')
    await expect(bar).toHaveCount(0)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-track-changes')
  }
})

test('the count in the status bar shows 200-letter manuscript sheets', async () => {
  test.setTimeout(60_000)
  const root = await manuscript()
  await writeFile(
    join(root, fileOf('엔터')),
    `${'가나 '.repeat(80).trim()}<del>지움</del>\n\n끝이다\n`,
  )
  const { launched, page, editor, open } = await openManuscript(root)
  try {
    await open('엔터')
    const counts = page.getByRole('dialog', { name: '글자 수' })
    const row = (name: string) => counts.getByRole('row', { name })
    const button = page.locator('.wp-count-button[title="글자 수"]')
    await button.click()
    await expect(row('공백 포함')).toContainText('242')
    await expect(row('200자 원고지')).toHaveText('200자 원고지 (매)2')
    // nothing is cut off at the side
    const body = counts.locator('.wp-wt-body')
    expect(await body.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await page.screenshot({ path: screenshotPath('wordpad2-count') })
    await page.keyboard.press('Escape')
    await expect(counts).toHaveCount(0)
    await expect(editor).toBeFocused()
    // ProseMirror puts its selection back 20 ms after a focus: no person types sooner
    await page.waitForTimeout(150)
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Shift+ArrowLeft')
    await page.keyboard.press('Shift+ArrowLeft')
    await page.waitForTimeout(150)
    await button.click()
    await expect(row('공백 포함')).toHaveText('글자 (공백 포함)2422')
    await expect(row('200자 원고지')).toHaveText('200자 원고지 (매)21')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-count')
  }
})

// The real Windows IME, with real key presses: run by hand (WORDPAD2_REAL_IME=1) while nobody is
// typing on the PC. The IME ends a syllable itself when Tab, Enter or an arrow comes in the middle.
test('the real Korean IME: keys pressed in the middle of a syllable', async () => {
  test.skip(!process.env.WORDPAD2_REAL_IME, 'WORDPAD2_REAL_IME=1 presses real keys on this PC')
  test.setTimeout(180_000)
  const { launched, page, editor, saved, open, end } = await openManuscript(await manuscript())
  const keys = async (list: string, idle = 0) => {
    const { pid, hwnd } = await launched.app.evaluate(({ BrowserWindow, webContents }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.isVisible())!
      win.focus()
      // each tab is a view of its own; real keys go to the one with the focus
      webContents
        .getAllWebContents()
        .find((w) => w.getURL().includes('://markdown/'))!
        .focus()
      return {
        pid: String(process.pid),
        hwnd: win.getNativeWindowHandle().readBigUInt64LE().toString(),
      }
    })
    const run = spawnSync(
      'powershell',
      [
        ...['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'tools/wordpad2/send-keys.ps1'],
        ...['-ProcessId', pid, '-Window', hwnd, '-Keys', list, '-IdleSeconds', String(idle)],
      ],
      { encoding: 'utf8' },
    )
    // stopped to keep keys out of another window: nothing to judge
    if (run.status !== 0) throw new Error(`send-keys: ${run.stdout.trim() || run.stderr}`)
    await page.waitForTimeout(200)
  }
  try {
    await test.step('typing, with the last syllable still open', async () => {
      await open('저장')
      await end()
      await keys('HANGUL,G,K,S', 30)
      await page.waitForTimeout(300)
      if ((await editor.textContent())?.includes('gks')) await keys('BACK,BACK,BACK,HANGUL,G,K,S')
      await keys('R,M,F')
      await saved('저장').toBe('처음.한글\n')
    })
    await test.step('Enter', async () => {
      await open('엔터')
      await end()
      await keys('G,K,S,ENTER,R,M,F')
      await saved('엔터').toBe('처음.한\n\n글\n')
    })
    await test.step('Tab in a list indents and the focus stays', async () => {
      await open('목록')
      // the end of the last item (Ctrl+End is the empty line after the list)
      await editor.locator('li').last().click()
      await page.keyboard.press('End')
      await page.waitForTimeout(100)
      await keys('G,K,S,TAB,R,M,F')
      await saved('목록').toMatch(/^- 하나\n\s+- 둘한글\n$/)
    })
    await test.step('Backspace takes the syllable apart, and the picture beside it stays', async () => {
      await open('그림')
      await end()
      await keys('G,K,S,BACK,BACK,BACK')
      await page.waitForTimeout(1500)
      await expect(editor.locator('img[src*="pic2.png"]')).toHaveCount(1)
      await keys('R,M,F')
      await saved('그림').toContain('(assets/pic2.png)글')
    })
    await test.step('autocorrect and a snippet, with the last syllable still open', async () => {
      await page.locator('.wp-ms').getByRole('button', { name: '상용구·자동 고침' }).click()
      const tools = page.getByRole('dialog', { name: '상용구·자동 고침' })
      await tools.getByLabel('Tab으로 상용구 펼치기').check()
      await tools.getByRole('button', { name: '상용구 넣기' }).click()
      await tools.getByLabel('줄임말 1').fill('주')
      await tools.getByLabel('바뀔 글 1').fill('주인공')
      await tools.getByRole('button', { name: '저장' }).click()
      await open('옮기기')
      await end()
      await page.waitForTimeout(150)
      await keys('SPACE,A,U,C,D,L,F,SPACE') // 몇일
      await expect.soft(editor).toHaveText('처음. 며칠 ')
      await keys('W,N,TAB') // 주
      await expect.soft(editor).toHaveText('처음. 며칠 주인공')
    })
    await test.step('a chapter name: Enter keeps the last syllable', async () => {
      await open('저장')
      await page.locator('.wp-ms').getByRole('button', { name: '저장', exact: true }).dblclick()
      const name = page.locator('.wp-ms-rename')
      await expect(name).toBeFocused()
      await keys('G,K,S,R,M,F,ENTER')
      await expect(name).toBeHidden()
      await expect(page.locator('.wp-ms [aria-current="page"]')).toHaveText('한글')
    })
    await test.step('text in the paint window: Enter puts it in whole', async () => {
      await page
        .locator('.wp-ms')
        .getByRole('button', { name: /그림판/ })
        .click()
      const paint = page.getByRole('dialog', { name: '그림판' })
      await expect(paint).toBeVisible()
      await paint.getByRole('button', { name: '글자', exact: true }).click()
      const box = (await paint.locator('canvas.wp-paint-canvas').boundingBox())!
      await page.mouse.click(box.x + 30, box.y + 30)
      const text = paint.getByRole('textbox', { name: '넣을 글자' })
      await expect(text).toBeFocused()
      await keys('G,K,S,R,M,F')
      await expect(text).toHaveValue('한글')
      await keys('ENTER')
      await expect(text).toBeHidden()
    })
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-ime-real')
  }
})
