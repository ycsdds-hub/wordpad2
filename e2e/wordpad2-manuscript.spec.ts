// wordpad2 fork: the manuscript pane in the built app. A manuscript folder
// (wordpad.json + scenes/*.md, the old wordpad app's format) opens in a
// markdown tab; clicking a chapter loads its file, typing saves it to disk,
// and new chapters and parts land in wordpad.json. Runs on a temporary copy:
// WORDPAD2_MS_DIR names a manuscript to copy (never the original), else a small
// one is made here.
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

interface Node {
  kind: 'folder' | 'scene'
  title: string
  file?: string
  children?: Node[]
}
interface Manifest {
  format: string
  title: string
  tree: Node[]
}

const scenes = (nodes: Node[]): Node[] =>
  nodes.flatMap((n) => (n.kind === 'scene' ? [n] : scenes(n.children ?? [])))

async function manuscriptCopy(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'wordpad2-ms-e2e-'))
  const source = process.env.WORDPAD2_MS_DIR
  if (source) {
    await cp(source, dir, { recursive: true })
    return dir
  }
  await mkdir(join(dir, 'scenes'))
  const manifest: Manifest = {
    format: 'wordpad/1',
    title: '시험 원고',
    tree: [
      {
        kind: 'folder',
        title: '1부',
        children: [
          { kind: 'scene', title: '1장', file: 'scenes/1장-a1.md' },
          { kind: 'scene', title: '2장', file: 'scenes/2장-a2.md' },
        ],
      },
    ],
  }
  const ids = ['p1', 'a1', 'a2']
  let i = 0
  const withIds = (nodes: Node[]): unknown[] =>
    nodes.map((n) => ({
      ...n,
      id: ids[i++],
      ...(n.children ? { children: withIds(n.children) } : {}),
    }))
  await writeFile(
    join(dir, 'wordpad.json'),
    JSON.stringify({ ...manifest, tree: withIds(manifest.tree) }, null, 2),
  )
  await writeFile(join(dir, 'scenes', '1장-a1.md'), '첫 장의 첫 문장.\n')
  await writeFile(
    join(dir, 'scenes', '2장-a2.md'),
    '둘째 장 ![그림|40|with-text](assets/pic.png) 그림 뒤.\n',
  )
  // a 2x2 picture in the manuscript's assets/, as the old wordpad app keeps them
  await mkdir(join(dir, 'assets'), { recursive: true })
  await writeFile(
    join(dir, 'assets', 'pic.png'),
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGP4z8DAwPAfgv8zAAAd8QP9viLjhgAAAABJRU5ErkJggg==',
      'base64',
    ),
  )
  return dir
}

test.use({ actionTimeout: 15_000 })

test('a manuscript folder opens in the markdown tab and saves chapters as you type', async () => {
  test.setTimeout(180_000)
  const root = await manuscriptCopy()
  const before = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')) as Manifest
  const firstFile = scenes(before.tree)[0]!.file!
  const startDir = await mkdtemp(join(tmpdir(), 'wordpad2-ms-start-'))
  const startPath = join(startDir, 'start.md')
  await writeFile(startPath, '# 시작\n')

  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    videoDir: 'wordpad2-manuscript',
    openFile: startPath,
  })
  try {
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    const editor = page.locator('.doc-editor')
    await expect(editor.locator('h1')).toHaveText('시작')

    await launched.app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    }, root)

    // a narrow window folds the view buttons into the ribbon's more menu
    const toggle = page.getByRole('button', { name: '원고', exact: true })
    if (!(await toggle.isVisible())) await page.getByRole('button', { name: '더 보기' }).click()
    await toggle.click()
    const pane = page.locator('.wp-ms')
    await expect(pane).toBeVisible()
    await pane.getByRole('button', { name: '원고 폴더 열기' }).click()

    // the outline shows, and the first chapter opens in the editor
    const tree = pane.getByRole('tree')
    await expect(tree.getByRole('treeitem').first()).toBeVisible()
    const firstTitle = scenes(before.tree)[0]!.title
    await expect(tree.locator('[aria-current="page"]')).toHaveText(firstTitle)
    const firstText = await readFile(join(root, firstFile), 'utf8')
    if (firstText.trim()) {
      await expect(editor).toContainText(
        firstText
          .trim()
          .split('\n')[0]!
          .replace(/[#*_>`]/g, '')
          .trim(),
      )
    }

    // typing saves the chapter file shortly after (0.8 s autosave)
    await editor.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' 덧붙인 문장')
    await expect
      .poll(async () => readFile(join(root, firstFile), 'utf8'), { timeout: 10_000 })
      .toContain('덧붙인 문장')

    // a new chapter: written to wordpad.json with its file, and opened
    await pane.getByRole('button', { name: '새 장' }).click()
    await expect
      .poll(
        async () => {
          const m = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')) as Manifest
          return scenes(m.tree).length
        },
        { timeout: 10_000 },
      )
      .toBe(scenes(before.tree).length + 1)
    const after = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')) as Manifest
    const added = scenes(after.tree).find(
      (s) => !scenes(before.tree).some((b) => b.file === s.file),
    )!
    await expect(tree.locator('[aria-current="page"]')).toHaveText(added.title)
    await page.keyboard.type('새 장의 글')
    await expect
      .poll(async () => readFile(join(root, added.file!), 'utf8'), { timeout: 10_000 })
      .toContain('새 장의 글')

    // back to the first chapter: its text (with the added sentence) comes back
    await tree.getByRole('button', { name: firstTitle, exact: true }).click()
    await expect(editor).toContainText('덧붙인 문장')

    // the tab and the status bar show the chapter's title, not its file name
    const shellPage = await waitForPageWithUrl(launched.app, 'shell/out')
    await expect(
      shellPage.locator('.tab-bar .tab-item:not(.tab-home)', { hasText: firstTitle }),
    ).toBeVisible()
    await expect(page.locator('.status-file')).toHaveText(firstTitle)

    // a new part
    await pane.getByRole('button', { name: '새 부' }).click()
    await expect
      .poll(async () => {
        const m = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')) as Manifest
        return m.tree.filter((n) => n.kind === 'folder').length
      })
      .toBe(before.tree.filter((n) => n.kind === 'folder').length + 1)

    // drag the new chapter into the new (last) part; Alt+Up brings it back out
    const lastPart = () =>
      readFile(join(root, 'wordpad.json'), 'utf8').then((t) => {
        const m = JSON.parse(t) as Manifest
        const parts = m.tree.filter((n) => n.kind === 'folder')
        return (parts[parts.length - 1]!.children ?? []).map((c) => c.title)
      })
    const partRows = pane.locator('.wp-ms-row:has(.wp-ms-label.part)')
    await tree
      .locator('.wp-ms-row', { has: page.getByRole('button', { name: added.title, exact: true }) })
      .dragTo(partRows.last())
    await expect.poll(lastPart).toEqual([added.title])
    // the row is rebuilt inside its new part after the drop: focus the new one
    const movedRow = pane.locator('.wp-ms-row:not(:has(.part))', { hasText: added.title })
    // the outline redraws while the move is saved: press only with the row focused, again if the redraw ate it
    await expect(async () => {
      const button = movedRow.getByRole('button', { name: added.title, exact: true })
      if ((await lastPart()).length > 0) {
        await button.focus()
        await expect(button).toBeFocused()
        await page.keyboard.press('Alt+ArrowUp')
      }
      expect(await lastPart()).toEqual([])
    }).toPass({ intervals: [500, 1000, 2000] })

    const manifestNow = async () =>
      JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')) as Manifest & {
        target?: number
        tree: Array<Node & { synopsis?: string; target?: number }>
      }

    // goal: the manuscript's target lands in wordpad.json
    await pane.getByRole('button', { name: '목표 정하기' }).click()
    await pane.getByRole('textbox', { name: '목표 글자 수' }).fill('50000')
    await page.keyboard.press('Enter')
    await expect.poll(async () => (await manifestNow()).target).toBe(50000)
    await expect(pane.locator('.wp-ms-goal-text')).toContainText('50,000')

    // snapshots of the open first chapter: keep, change, restore
    await pane.getByRole('button', { name: '스냅샷' }).click()
    await pane.getByRole('textbox', { name: '이름 (선택)' }).fill('처음 판')
    await pane.getByRole('button', { name: '지금 글 남기기' }).click()
    await expect(pane.locator('.wp-ms-snap-name').first()).toContainText('처음 판')
    const keptText = await readFile(join(root, firstFile), 'utf8')
    await editor.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' 지울 문장')
    await expect
      .poll(async () => readFile(join(root, firstFile), 'utf8'), { timeout: 10_000 })
      .toContain('지울 문장')
    await pane
      .locator('.wp-ms-snap-list li', { hasText: '처음 판' })
      .getByRole('button', { name: '비교' })
      .click()
    // the compare marks the typed words as inserted (it may split them into pieces)
    await expect
      .poll(async () => (await pane.locator('.wp-ms-diff ins').allInnerTexts()).join(' '))
      .toMatch(/지울[\s\S]*문장/)
    page.once('dialog', (d) => void d.accept())
    await pane
      .locator('.wp-ms-snap-list li', { hasText: '처음 판' })
      .getByRole('button', { name: '되돌리기' })
      .click()
    await expect.poll(async () => readFile(join(root, firstFile), 'utf8')).toBe(keptText)
    await expect(editor).not.toContainText('지울 문장')
    await expect(pane.locator('.wp-ms-snap-auto').first()).toBeVisible()
    await page.screenshot({ path: screenshotPath('wordpad2-manuscript-snapshots') })
    await pane.getByRole('button', { name: '목차로' }).click()

    // corkboard: a card per chapter; the synopsis lands in wordpad.json
    await pane.getByRole('button', { name: '코르크보드' }).click()
    const board = page.getByRole('dialog', { name: '코르크보드' })
    await expect(board.locator('.wp-cork-card')).toHaveCount(
      scenes((await manifestNow()).tree).length,
    )
    const card = board.locator('.wp-cork-card', { hasText: firstTitle }).first()
    await card.getByRole('textbox', { name: '줄거리' }).fill('주인공이 길을 떠난다')
    await card.getByRole('textbox', { name: '목표' }).click()
    await expect
      .poll(
        async () =>
          scenes((await manifestNow()).tree).find((s) => s.title === firstTitle)?.synopsis,
      )
      .toBe('주인공이 길을 떠난다')
    await page.screenshot({ path: screenshotPath('wordpad2-manuscript-corkboard') })
    await page.keyboard.press('Escape')
    await expect(board).toHaveCount(0)

    // the format stays the old app's
    const final = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')) as Manifest
    expect(final.format).toBe('wordpad/1')
    await page.screenshot({ path: screenshotPath('wordpad2-manuscript') })
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-manuscript')
  }
})

test('the manuscript open at quit comes back at launch, unless it was saved and left', async () => {
  test.setTimeout(240_000)
  const root = await manuscriptCopy()
  const before = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')) as Manifest
  const second = scenes(before.tree)[1] ?? scenes(before.tree)[0]!
  const userDataDir = await mkdtemp(join(tmpdir(), 'wordpad2-ms-userdata-'))

  // first run: open the manuscript, move to the second chapter, type, quit
  const startDir = await mkdtemp(join(tmpdir(), 'wordpad2-ms-start-'))
  await writeFile(join(startDir, 'start.md'), '# 시작\n')
  let launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    userDataDir,
    recordVideo: false,
    openFile: join(startDir, 'start.md'),
  })
  try {
    await launched.app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    }, root)
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    const toggle = page.getByRole('button', { name: '원고', exact: true })
    if (!(await toggle.isVisible())) await page.getByRole('button', { name: '더 보기' }).click()
    await toggle.click()
    const pane = page.locator('.wp-ms')
    await pane.getByRole('button', { name: '원고 폴더 열기' }).click()
    await pane.getByRole('tree').getByRole('button', { name: second.title, exact: true }).click()
    await expect(pane.locator('[aria-current="page"]')).toHaveText(second.title)
    await page.locator('.doc-editor').click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(' 다시 켜기 시험')
    await expect
      .poll(async () => readFile(join(root, second.file!), 'utf8'), { timeout: 10_000 })
      .toContain('다시 켜기 시험')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-manuscript-resume-1')
  }

  // second run: the same chapter is back, with its text; then Ctrl+S and quit
  launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    userDataDir,
    recordVideo: false,
  })
  try {
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    const pane = page.locator('.wp-ms')
    await expect(pane.locator('[aria-current="page"]')).toHaveText(second.title, {
      timeout: 20_000,
    })
    await expect(page.locator('.doc-editor')).toContainText('다시 켜기 시험')
    await page.screenshot({ path: screenshotPath('wordpad2-manuscript-resume') })
    await page.locator('.doc-editor').click()
    await page.keyboard.press('Control+s')
    await expect
      .poll(
        async () =>
          JSON.parse(await readFile(join(userDataDir, 'wordpad2-manuscript-session.json'), 'utf8'))
            .startNew,
      )
      .toBe(true)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-manuscript-resume-2')
  }

  // third run: the manuscript is open, but on a blank document
  launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    userDataDir,
    recordVideo: false,
  })
  try {
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    const pane = page.locator('.wp-ms')
    await expect(pane.getByRole('tree')).toBeVisible({ timeout: 20_000 })
    await expect(pane.locator('[aria-current="page"]')).toHaveCount(0)
    await expect(page.locator('.doc-editor')).not.toContainText('다시 켜기 시험')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-manuscript-resume-3')
  }
})

test('a chapter shows its pictures from the manuscript assets/, at the width its name gives', async () => {
  const root = await manuscriptCopy()
  const manifest = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')) as Manifest
  // the first chapter that has a wordpad picture `![name|width…](assets/…)`
  let target: (Node & { file?: string }) | undefined
  let width = 0
  for (const s of scenes(manifest.tree)) {
    const m = /!\[[^\]|]*\|(\d+)[^\]]*\]\(assets\//.exec(
      await readFile(join(root, s.file!), 'utf8'),
    )
    if (m) {
      target = s
      width = Number(m[1])
      break
    }
  }
  expect(target).toBeDefined()
  const startDir = await mkdtemp(join(tmpdir(), 'wordpad2-ms-img-'))
  await writeFile(join(startDir, 'start.md'), '# 시작\n')
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    recordVideo: false,
    openFile: join(startDir, 'start.md'),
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
    await pane.getByRole('tree').getByRole('button', { name: target!.title, exact: true }).click()
    const img = page.locator('.doc-editor img[src*="assets/"]').first()
    await expect(img).toBeVisible()
    // it loaded (the md-asset gate served it), and it is drawn at the width in its name
    await expect
      .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0)
    expect(Math.round((await img.boundingBox())!.width)).toBe(width)
    await page.screenshot({ path: screenshotPath('wordpad2-manuscript-image') })

    // 2b: click the picture; its bar changes the width and the wrap, saved into its name
    const chapterFile = join(root, target!.file!)
    const altInFile = async () =>
      /!\[([^\]]*)\]\(assets\//.exec(await readFile(chapterFile, 'utf8'))?.[1] ?? ''
    const nameBefore = (await altInFile()).split('|')[0]
    await img.click()
    const bar = page.getByRole('toolbar', { name: '그림' })
    await expect(bar).toBeVisible()
    const widthBox = bar.getByRole('textbox', { name: '폭 (px)' })
    await widthBox.fill('30')
    await widthBox.press('Enter')
    await expect.poll(altInFile, { timeout: 10_000 }).toMatch(/\|30(\||$)/)
    expect(Math.round((await img.boundingBox())!.width)).toBe(30)
    await bar.getByRole('combobox', { name: '배치' }).selectOption('square-right')
    await expect.poll(altInFile, { timeout: 10_000 }).toBe(`${nameBefore}|30|square-right`)
    // drag the corner handle 40px wider
    const handle = page.getByRole('slider', { name: '끌어서 크기 바꾸기' })
    const hb = (await handle.boundingBox())!
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
    await page.mouse.down()
    await page.mouse.move(hb.x + hb.width / 2 + 20, hb.y + hb.height / 2, { steps: 4 })
    await page.mouse.move(hb.x + hb.width / 2 + 40, hb.y + hb.height / 2, { steps: 4 })
    await page.mouse.up()
    await expect.poll(altInFile, { timeout: 10_000 }).toBe(`${nameBefore}|70|square-right`)
    await page.screenshot({ path: screenshotPath('wordpad2-manuscript-image-bar') })

    // 2c: draw on the picture in the paint window; it is saved as a listed PNG drawing
    const pngWidth = (b: Buffer) => b.readUInt32BE(16)
    const listed = async () =>
      (
        JSON.parse(
          await readFile(join(root, 'assets.json'), 'utf8').catch(() => '{"assets":[]}'),
        ) as {
          assets: { file: string; kind?: string; name: string }[]
        }
      ).assets
    const srcInFile = async () =>
      /!\[[^\]]*\]\((assets\/[^)\s]+)\)/.exec(await readFile(chapterFile, 'utf8'))?.[1] ?? ''
    const srcBefore = await srcInFile()
    const bytesBefore = await readFile(join(root, srcBefore))
    await img.click()
    await bar.getByRole('button', { name: /그림판/ }).click()
    const paint = page.getByRole('dialog', { name: '그림판' })
    await expect(paint).toBeVisible()
    const canvas = paint.locator('canvas.wp-paint-canvas')
    await expect
      .poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).width))
      .toBeGreaterThan(0)
    // a bigger canvas to draw on: width and height boxes, Enter
    await paint.getByRole('spinbutton', { name: '그림 가로' }).fill('200')
    await paint.getByRole('spinbutton', { name: '그림 가로' }).press('Enter')
    await paint.getByRole('spinbutton', { name: '그림 세로' }).fill('120')
    await paint.getByRole('spinbutton', { name: '그림 세로' }).press('Enter')
    await expect.poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).height)).toBe(120)
    const stroke = async (from: [number, number], to: [number, number]) => {
      const cb = (await canvas.boundingBox())!
      await page.mouse.move(cb.x + from[0], cb.y + from[1])
      await page.mouse.down()
      await page.mouse.move(cb.x + (from[0] + to[0]) / 2, cb.y + (from[1] + to[1]) / 2, {
        steps: 4,
      })
      await page.mouse.move(cb.x + to[0], cb.y + to[1], { steps: 4 })
      await page.mouse.up()
    }
    await stroke([20, 20], [180, 100])
    await expect
      .poll(
        async () => {
          const s = await srcInFile()
          const b = await readFile(join(root, s)).catch(() => null)
          return Boolean(b && (s !== srcBefore || !b.equals(bytesBefore)) && pngWidth(b) === 200)
        },
        { timeout: 10_000 },
      )
      .toBe(true)
    const drawn = await srcInFile()
    expect((await listed()).some((a) => a.file === drawn)).toBe(true)
    // □ full screen and back
    await paint.getByRole('button', { name: '전체 화면' }).click()
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
    await paint.getByRole('button', { name: '전체 화면 끝' }).click()
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false)
    await paint.getByRole('button', { name: '완료' }).click()
    await expect(paint).toBeHidden()

    // a new drawing from the pane: text, then select an area and crop the canvas to it
    const drawingsBefore = (await listed()).filter((a) => a.kind === 'drawing').length
    await img.click()
    await page.keyboard.press('Control+End')
    await pane.getByRole('button', { name: /그림판/ }).click()
    await expect(paint).toBeVisible()
    await expect.poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).width)).toBe(600)
    await paint.getByRole('button', { name: '글자', exact: true }).click()
    const cb = (await canvas.boundingBox())!
    await page.mouse.click(cb.x + 30, cb.y + 30)
    const textBox = paint.getByRole('textbox', { name: '넣을 글자' })
    await expect(textBox).toBeFocused()
    await page.keyboard.type('그림 글자')
    await page.keyboard.press('Enter')
    await expect(textBox).toBeHidden()
    await paint.getByRole('button', { name: '영역 선택' }).click()
    await stroke([10, 10], [310, 110])
    await paint.getByRole('button', { name: '선택 영역으로 자르기' }).click()
    await expect.poll(() => canvas.evaluate((c) => (c as HTMLCanvasElement).width)).toBe(300)
    await page.screenshot({ path: screenshotPath('wordpad2-manuscript-paint') })
    await paint.getByRole('button', { name: '완료' }).click()
    await expect(paint).toBeHidden()
    await expect
      .poll(async () => (await listed()).filter((a) => a.kind === 'drawing').length, {
        timeout: 10_000,
      })
      .toBe(drawingsBefore + 1)
    const newest = (await listed()).at(-1)!
    expect(newest.name).toMatch(/^그림판 \d+$/)
    await expect
      .poll(async () => pngWidth(await readFile(join(root, newest.file))), { timeout: 10_000 })
      .toBe(300)
    await expect
      .poll(async () => readFile(chapterFile, 'utf8'), { timeout: 10_000 })
      .toContain(`](${newest.file})`)

    // 2d: paste two pictures at the end of the chapter; each is kept as "그림 N" with a PNG
    // drawing copy "그림판 N", and the second goes beside the first
    const before = await listed()
    await page.locator(`.doc-editor img[src*="${newest.file}"]`).click()
    await page.keyboard.press('Control+End')
    await page.keyboard.press('Enter')
    const paste = (w: number, h: number) =>
      page.evaluate(
        async ([pw, ph]) => {
          const c = Object.assign(document.createElement('canvas'), { width: pw, height: ph })
          const g = c.getContext('2d')!
          g.fillStyle = '#3366cc'
          g.fillRect(0, 0, pw, ph)
          const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
          const data = new DataTransfer()
          data.items.add(new File([blob], 'pasted.png', { type: 'image/png' }))
          const target = document.activeElement ?? document.querySelector('.doc-editor')!
          target.dispatchEvent(
            new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
          )
        },
        [w, h],
      )
    const pastedRow = async () => {
      const text = await readFile(chapterFile, 'utf8')
      return /!\[그림판\|with-text\]\((assets\/[^)]+\.png)\)!\[그림판\|with-text\]\((assets\/[^)]+\.png)\)/.exec(
        text,
      )
    }
    await paste(50, 40)
    const options = page.getByRole('toolbar', { name: '붙여넣기 옵션' })
    await expect(options).toBeVisible()
    await paste(60, 30)
    await expect.poll(async () => Boolean(await pastedRow()), { timeout: 10_000 }).toBe(true)
    const [, first, second] = (await pastedRow())!
    const added = (await listed()).slice(before.length)
    expect(added.map((a) => a.name.replace(/\d+$/, 'N'))).toEqual([
      '그림 N',
      '그림판 N',
      '그림 N',
      '그림판 N',
    ])
    expect(added.filter((a) => a.kind === 'drawing').map((a) => a.file)).toEqual([first, second])
    expect(pngWidth(await readFile(join(root, second!)))).toBe(60)
    await expect(options).toBeVisible()
    await expect(options.getByRole('button', { name: '나란히' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.screenshot({ path: screenshotPath('wordpad2-manuscript-paste') })
    // 새 줄에: the last picture takes its own line again; 나란히 puts it back
    await options.getByRole('button', { name: '새 줄에' }).click()
    await expect
      .poll(async () => readFile(chapterFile, 'utf8'), { timeout: 10_000 })
      .toContain(`![그림판](${second})`)
    await options.getByRole('button', { name: '나란히' }).click()
    await expect.poll(async () => (await pastedRow())?.[2], { timeout: 10_000 }).toBe(second)

    // 2d-2: put the second into the first; the paint window opens with it laid on top, placed by
    // 붙이기 확정. The first keeps a record (base drawing + the second), and 떼어 내기 undoes it.
    await options.getByRole('button', { name: '앞 그림 안에 넣기' }).click()
    await expect(paint).toBeVisible()
    await expect(paint.getByLabel('옮기는 조각')).toBeVisible()
    await paint.getByRole('button', { name: '붙이기 확정' }).click()
    await paint.getByRole('button', { name: '완료' }).click()
    await expect(paint).toBeHidden()
    const merged = async () => {
      const text = await readFile(chapterFile, 'utf8')
      return new RegExp(
        `!\\[그림판\\|with-text\\]\\(${first!.replace(/[.]/g, '\\.')} "wp-layers (\\S+)@base (\\S+)@\\d+,\\d+,\\d+,\\d+"\\)`,
      ).exec(text)
    }
    await expect.poll(async () => Boolean(await merged()), { timeout: 10_000 }).toBe(true)
    const [, base, item] = (await merged())!
    expect(item).toBe(second)
    expect((await readFile(chapterFile, 'utf8')).includes(`](${second})`)).toBe(false)
    expect((await listed()).find((a) => a.file === base)?.kind).toBe('drawing')
    expect(pngWidth(await readFile(join(root, base!)))).toBe(50)
    await page.locator(`.doc-editor img[src*="${first}"]`).click()
    await bar.getByRole('button', { name: '떼어 내기' }).click()
    await expect
      .poll(async () => readFile(chapterFile, 'utf8'), { timeout: 10_000 })
      .toMatch(
        new RegExp(
          `!\\[그림판\\|with-text\\]\\(${base!.replace(/[.]/g, '\\.')}\\)!\\[그림\\|\\d+\\|with-text\\]\\(${second!.replace(/[.]/g, '\\.')}\\)`,
        ),
      )

    // 2d-3: the paint window lists the pasted originals; one laid on is recorded and cannot be
    // deleted, one nothing uses goes with its file
    const [usedPic, sparePic] = (await listed()).filter((x) => x.kind !== 'drawing').slice(-2)
    // Electron's confirm() is an OS box Playwright cannot answer: count the questions, say yes
    await page.evaluate(() => {
      const w = window as unknown as { asked: number }
      w.asked = 0
      window.confirm = () => Boolean(++w.asked)
    })
    await page.locator(`.doc-editor img[src*="${base}"]`).click()
    await bar.getByRole('button', { name: /그림판/ }).click()
    const pictures = paint.getByRole('complementary', { name: '그림 목록' })
    await pictures.getByRole('button', { name: `${usedPic!.name} 그림판에 올리기` }).click()
    await expect(paint.getByLabel('옮기는 조각')).toBeVisible()
    await page.screenshot({ path: screenshotPath('wordpad2-manuscript-pictures') })
    await paint.getByRole('button', { name: '붙이기 확정' }).click()
    await pictures.getByRole('button', { name: `${usedPic!.name} 지우기` }).click()
    await expect(paint.getByRole('status')).toContainText('쓰고 있어 지우지 않았습니다')
    expect((await listed()).some((x) => x.file === usedPic!.file)).toBe(true)
    await pictures.getByRole('button', { name: `${sparePic!.name} 지우기` }).click()
    await expect(pictures.getByRole('button', { name: `${sparePic!.name} 지우기` })).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(2)
    expect((await listed()).some((x) => x.file === sparePic!.file)).toBe(false)
    expect(await readFile(join(root, sparePic!.file)).catch(() => null)).toBeNull()
    await paint.getByRole('button', { name: '완료' }).click()
    await expect(paint).toBeHidden()
    await expect
      .poll(async () => readFile(chapterFile, 'utf8'), { timeout: 10_000 })
      .toContain(`${usedPic!.file}@`)
    expect((await readFile(join(root, usedPic!.file))).length).toBeGreaterThan(0)

    // 2e: empty lines between two pictures. Backspace takes the lines out, then puts the pictures
    // side by side, then deletes the one before the cursor
    const between = async () => {
      const text = await readFile(chapterFile, 'utf8')
      const from = text.indexOf(`](${base}`)
      const to = text.indexOf(`](${second})`)
      if (from < 0 || to < 0) return null
      return text.slice(text.indexOf(')', from) + 1, text.lastIndexOf('![', to))
    }
    expect(await between()).toBe('')
    await page.locator(`.doc-editor img[src*="${second}"]`).click()
    await page.keyboard.press('ArrowLeft')
    for (let i = 0; i < 3; i++) await page.keyboard.press('Enter')
    await expect
      .poll(async () => ((await between()) ?? '').length, { timeout: 10_000 })
      .toBeGreaterThan(2)
    await page.keyboard.press('ArrowLeft')
    // the editor takes an arrow key's new cursor a moment after the screen does
    await expect
      .poll(() =>
        page.evaluate(() => {
          const el = document.querySelector('.doc-editor') as unknown as {
            editor: { state: { selection: { $from: { parent: { childCount: number } } } } }
          }
          return el.editor.state.selection.$from.parent.childCount
        }),
      )
      .toBe(0)
    await page.keyboard.press('Backspace')
    await expect.poll(between, { timeout: 10_000 }).toMatch(/^\r?\n\r?\n$/)
    await page.keyboard.press('Backspace')
    await expect.poll(between, { timeout: 10_000 }).toBe('')
    await page.keyboard.press('Backspace')
    await expect
      .poll(async () => (await readFile(chapterFile, 'utf8')).includes(`](${base}`), {
        timeout: 10_000,
      })
      .toBe(false)
    expect(await readFile(chapterFile, 'utf8')).toContain(`](${second})`)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-manuscript-image')
  }
})
