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
  await writeFile(join(dir, 'scenes', '2장-a2.md'), '둘째 장.\n')
  return dir
}

test.use({ actionTimeout: 15_000 })

test('a manuscript folder opens in the markdown tab and saves chapters as you type', async () => {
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

    // a new part
    await pane.getByRole('button', { name: '새 부' }).click()
    await expect
      .poll(async () => {
        const m = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')) as Manifest
        return m.tree.filter((n) => n.kind === 'folder').length
      })
      .toBe(before.tree.filter((n) => n.kind === 'folder').length + 1)

    // the format stays the old app's
    const final = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')) as Manifest
    expect(final.format).toBe('wordpad/1')
    await page.screenshot({ path: screenshotPath('wordpad2-manuscript') })
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-manuscript')
  }
})
