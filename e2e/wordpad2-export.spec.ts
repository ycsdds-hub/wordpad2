// wordpad2 fork: a whole manuscript exported from the built app as Word, PDF and Hangul files.
// WORDPAD2_EXPORT_DIR keeps the three files for a look.
import { execFile } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { test, expect } from '@playwright/test'
import JSZip from 'jszip'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

const run = promisify(execFile)
test.use({ actionTimeout: 15_000 })

const PIC =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGP4z8DAwPAfgv8zAAAd8QP9viLjhgAAAABJRU5ErkJggg=='

async function manuscript(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'wordpad2-export-e2e-'))
  await mkdir(join(dir, 'scenes'))
  await mkdir(join(dir, 'assets'))
  await writeFile(join(dir, 'assets', 'pic.png'), Buffer.from(PIC, 'base64'))
  const scene = (id: string, title: string) => ({
    kind: 'scene',
    id,
    title,
    file: `scenes/${id}.md`,
  })
  await writeFile(
    join(dir, 'wordpad.json'),
    JSON.stringify({
      format: 'wordpad/1',
      title: '시험 원고',
      tree: [
        {
          kind: 'folder',
          id: 'p1',
          title: '첫째 부',
          children: [scene('a1', '하나 장'), scene('a2', '둘 장')],
        },
        { kind: 'folder', id: 'p2', title: '둘째 부', children: [scene('b1', '셋 장')] },
      ],
    }),
  )
  const chapter = (id: string, text: string) => writeFile(join(dir, 'scenes', `${id}.md`), text)
  await chapter(
    'a1',
    '첫 문장 <ins>더한말</ins><del>지운말</del> **굵게**.\n\n- 목록 하나\n- 목록 둘\n\n![그림|40|square-left](assets/pic.png)\n',
  )
  await chapter(
    'a2',
    '둘째 장 글.\n\n| 가 | 나 |\n| --- | --- |\n| 칸1[^1] | 칸2 |\n\n없는 그림 ![x](assets/none.png)\n\n[^1]: 표 각주\n',
  )
  await chapter('b1', '셋째 장 글[^1].\n\n[^1]: 각주 글\n')
  return dir
}

/** body paragraph texts, read with the engine build the Hangul editor runs */
async function hangulTexts(path: string): Promise<string> {
  const vendor = join(__dirname, '../vendor/rhwp-core')
  const script = `
    import { readFileSync } from 'node:fs'
    const { default: init, HwpDocument } = await import(${JSON.stringify(pathToFileURL(join(vendor, 'rhwp.js')).href)})
    await init({ module_or_path: readFileSync(${JSON.stringify(join(vendor, 'rhwp_bg.wasm'))}) })
    const doc = new HwpDocument(readFileSync(process.argv[1]))
    const texts = []
    for (let s = 0; s < doc.getSectionCount(); s++)
      for (let p = 0; p < doc.getParagraphCount(s); p++) {
        const n = doc.getParagraphLength(s, p)
        texts.push(n ? doc.getTextRange(s, p, 0, n) : '')
        for (let c = 0; c < 4; c++)
          try {
            texts.push(...JSON.parse(doc.getFootnoteInfo(s, p, c)).texts)
          } catch {}
      }
    process.stdout.write(texts.join('\\n'))`
  return (await run(process.execPath, ['--input-type=module', '-e', script, path])).stdout
}

test('the manuscript is exported as Word, PDF and Hangul files', async () => {
  test.setTimeout(90_000)
  const root = await manuscript()
  const out = await mkdtemp(join(tmpdir(), 'wordpad2-export-out-'))
  const start = join(out, 'start.md')
  await writeFile(start, '# 시작\n')
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    videoDir: 'wordpad2-export',
    openFile: start,
  })
  try {
    const page = await waitForPageWithUrl(launched.app, '://markdown/')
    await launched.app.evaluate(
      ({ dialog }, [dir, target]) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
        dialog.showMessageBox = (async () => ({ response: 0, checkboxChecked: false })) as never
        const host = globalThis as unknown as { __ext: string }
        dialog.showSaveDialog = (async () => ({
          canceled: false,
          filePath: `${target}/out.${host.__ext}`,
        })) as never
      },
      [root, out] as const,
    )
    const toggle = page.getByRole('button', { name: '원고', exact: true })
    if (!(await toggle.isVisible())) await page.getByRole('button', { name: '더 보기' }).click()
    await toggle.click()
    const pane = page.locator('.wp-ms')
    await pane.getByRole('button', { name: '원고 폴더 열기' }).click()
    const editor = page.locator('.doc-editor')
    await expect(editor).toContainText('첫 문장')

    // typed a moment ago and not yet saved: it must be in the files too
    await editor.locator('p').first().click()
    await page.keyboard.press('Home')
    await page.keyboard.type('NEW ')

    await pane.getByRole('button', { name: '원고 내보내기' }).click()
    const dialog = page.getByRole('dialog', { name: '원고 내보내기' })
    await expect(dialog).toBeVisible()
    await dialog.getByLabel('표지').check()
    await dialog.getByLabel('목차').check()
    await dialog.getByLabel('장 이름').check()
    await dialog.getByLabel('용지').selectOption('A5')
    await dialog.getByLabel('새 쪽에서 시작').selectOption('part')
    await dialog.getByLabel('쪽 번호').selectOption('ofTotal')
    await dialog.getByLabel('머리글', { exact: true }).fill('{제목} 머리')
    await dialog.getByLabel('바닥글', { exact: true }).fill('바닥 글')
    // nothing in the window is cut off sideways
    const wide = await dialog.evaluate((el) =>
      [el, ...el.querySelectorAll('*')]
        .filter((x) => x.scrollWidth > x.clientWidth + 1 && x.clientWidth > 0)
        .map((x) => x.className || x.tagName),
    )
    expect(wide.filter((c) => c !== 'SELECT' && c !== 'wp-ms-input')).toEqual([])
    await page.screenshot({ path: screenshotPath('wordpad2-export-dialog') })

    const files: Record<string, string> = {}
    for (const [ext, kind] of [
      ['docx', /Word/],
      ['pdf', 'PDF'],
      ['hwp', /한글/],
    ] as const) {
      await launched.app.evaluate((_e, value) => {
        ;(globalThis as unknown as { __ext: string }).__ext = value
      }, ext)
      await dialog.getByRole('radio', { name: kind }).check()
      await dialog.getByRole('button', { name: '내보내기', exact: true }).click()
      // the one picture that is not there is told, by name
      await expect(dialog.getByRole('alert')).toContainText('assets/none.png', { timeout: 60_000 })
      files[ext] = join(out, `out.${ext}`)
    }
    if (process.env.WORDPAD2_EXPORT_DIR)
      for (const path of Object.values(files))
        await cp(path, join(process.env.WORDPAD2_EXPORT_DIR, path.split(/[\\/]/).pop()!))

    // the Word file comes back as a new part, a chapter for each part's heading, and the first opens
    await dialog.getByRole('button', { name: '닫기' }).click()
    const tree = pane.getByRole('tree')
    const before = await tree.getByRole('treeitem').count()
    await pane.locator('input[type="file"]').setInputFiles(files.docx!)
    await expect(pane.getByRole('status')).toContainText('장 3개를 가져왔습니다', {
      timeout: 30_000,
    })
    await expect(tree.getByRole('treeitem')).toHaveCount(before + 4)
    await expect(editor).toContainText('시험 원고')
    await tree.getByRole('treeitem', { name: '첫째 부' }).last().click()
    await expect(editor).toContainText('NEW 첫 문장')
    await expect
      .poll(() =>
        editor
          .locator('img[src]')
          .evaluateAll((all) => all.map((i) => (i as HTMLImageElement).naturalWidth)),
      )
      .toEqual([2])
    await page.screenshot({ path: screenshotPath('wordpad2-import') })
    const outline = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8')).tree
    expect(outline).toHaveLength(3)
    const texts = await Promise.all(
      outline[2].children.map((c: { file: string }) => readFile(join(root, c.file), 'utf8')),
    )
    expect(texts[1]).toContain('| 칸1[^1] | 칸2')
    expect(texts[1]).toMatch(/!\[그림\|40\|square-left\]\(assets\/\w+\.png\)/)
    expect(texts[2]).toContain('[^1]: 각주 글')
    // what is not a Word file changes nothing and is told
    await pane.locator('input[type="file"]').setInputFiles(start)
    await expect(pane.getByRole('status')).toContainText('가져오지 못했습니다')

    // the page setup is kept with the manuscript
    const saved = JSON.parse(await readFile(join(root, 'wordpad.json'), 'utf8'))
    expect(saved.pageSetup).toMatchObject({ paper: 'A5', newPageFor: 'part', titlePage: true })

    // Word
    const zip = await JSZip.loadAsync(await readFile(files.docx!))
    const parts = Object.keys(zip.files)
    const xml = await zip.file('word/document.xml')!.async('string')
    const text = xml.replace(/<[^>]+>/g, '')
    const order = ['시험 원고', '목차', 'NEW 첫 문장', '더한말', '칸1', '둘째 부', '셋째 장 글']
    let at = -1
    for (const word of order) {
      const next = text.indexOf(word, at + 1)
      expect(next, word).toBeGreaterThan(at)
      at = next
    }
    expect(text).not.toContain('지운말')
    expect(text).not.toContain('\ue010')
    expect(xml).toMatch(/<w:pgSz[^>]*w:w="8391"[^>]*w:h="11906"/)
    // both chapters have a [^1]: two notes, the first of them in a table
    expect(xml.match(/<w:footnoteReference w:id="\d"\/>/g)).toHaveLength(2)
    expect(xml).toMatch(/<w:tc>(?:(?!<\/w:tc>).)*<w:footnoteReference w:id="1"\/>/)
    expect(xml).not.toContain('\ue011')
    const notes = await zip.file('word/footnotes.xml')!.async('string')
    expect(notes.indexOf('각주 글')).toBeGreaterThan(notes.indexOf('표 각주'))
    // the table is as wide as the A5 text (148 - 2 x 19.5 mm)
    const width = Number(/<w:tblW w:w="(\d+)"/.exec(xml)![1])
    expect(Math.abs(width - (109 * 1440) / 25.4)).toBeLessThan(3)
    expect(xml).toContain('w:titlePg')
    expect(xml.match(/<w:pageBreakBefore\/>/g)).toHaveLength(3)
    expect(parts.some((p) => p.startsWith('word/media/'))).toBe(true)
    const rest = await Promise.all(
      parts
        .filter((p) => /word\/(header|footer)\d*\.xml/.test(p))
        .map((p) => zip.file(p)!.async('string')),
    )
    const all = rest.join('')
    expect(all).toContain('시험 원고 머리')
    expect(all).toContain('바닥 글')
    expect(all).toMatch(/NUMPAGES/)

    // PDF: the page texts in order
    const { stdout } = await run('pdftotext', ['-enc', 'UTF-8', '-layout', files.pdf!, '-'])
    const pages = stdout.split('\f').slice(0, -1)
    expect(pages[0]).toContain('시험 원고')
    expect(pages[0]).not.toContain('바닥 글')
    expect(pages[1]).toContain('목차')
    expect(pages[1]).toContain('시험 원고 머리')
    expect(pages[2]).toContain('NEW 첫 문장')
    expect(pages[3]).toContain('둘째 부')
    expect(pages[3]).toContain('각주 글')
    expect(pages[3]).toMatch(/4\s*\/\s*4/)
    expect(stdout).not.toContain('[^')
    expect(stdout).not.toContain('지운말')

    // Hangul
    const hangul = await hangulTexts(files.hwp!)
    for (const word of ['시험 원고', 'NEW 첫 문장', '둘째 부', '셋째 장 글', '각주 글', '표 각주'])
      expect(hangul).toContain(word)
    expect(hangul).not.toContain('지운말')
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-export')
  }
})
