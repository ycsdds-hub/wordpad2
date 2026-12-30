// wordpad2 fork: files whose extension no editor knows, dropped on the home screen of the built
// app, open in the editor their content belongs to, after one question; the rest is named.
import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl } from './helpers'
import { buildDocx } from '../packages/docx-engine/tests/helpers/build-docx'

test('dropped files of unknown extensions open by their content', async () => {
  test.setTimeout(120_000)
  const root = await mkdtemp(join(tmpdir(), 'wordpad2-unknown-'))
  const files = {
    '보고서.abc': await buildDocx({ bodyXml: '<w:p><w:r><w:t>모르는 워드</w:t></w:r></w:p>' }),
    '쪽지.xyz': Buffer.from('<!doctype html><p>모르는 웹 쪽</p>'),
    '기록.log': Buffer.from('모르는 글'),
    '프로그램.bin': Buffer.from([0x4d, 0x5a, 0, 1]),
  }
  for (const [name, bytes] of Object.entries(files)) await writeFile(join(root, name), bytes)
  const launched = await launchShell({
    onboardingSeen: true,
    lang: 'ko',
    videoDir: 'wordpad2-unknown-file',
  })
  try {
    await launched.app.evaluate(({ dialog }) => {
      const asked: string[] = []
      ;(globalThis as unknown as { __asked: string[] }).__asked = asked
      dialog.showMessageBox = (async (...args: unknown[]) => {
        const box = args.at(-1) as { message: string; detail?: string }
        asked.push(`${box.message}\n${box.detail ?? ''}`)
        return { response: 0, checkboxChecked: false }
      }) as typeof dialog.showMessageBox
    })
    const home = launched.page
    await home.waitForFunction(() => (document.body?.innerText ?? '').trim().length > 0)
    await home.waitForTimeout(800)
    const cdp = await home.context().newCDPSession(home)
    const data = {
      items: [],
      files: Object.keys(files).map((name) => join(root, name)),
      dragOperationsMask: 1,
    }
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const)
      await cdp.send('Input.dispatchDragEvent', { type, x: 500, y: 400, data })

    const word = await waitForPageWithUrl(launched.app, '/docs/')
    await expect(word.locator('.ProseMirror').first()).toContainText('모르는 워드', {
      timeout: 60_000,
    })
    await waitForPageWithUrl(launched.app, '/html/')
    const text = await waitForPageWithUrl(launched.app, '/markdown/')
    await expect(text.locator('body')).toContainText('모르는 글', { timeout: 60_000 })

    const asked = await launched.app.evaluate(
      () => (globalThis as unknown as { __asked: string[] }).__asked,
    )
    expect(asked).toHaveLength(2)
    expect(asked[0]).toContain('보고서.abc → 보고서.docx')
    expect(asked[0]).toContain('쪽지.xyz → 쪽지.html')
    expect(asked[0]).toContain('기록.log → 기록.txt')
    expect(asked[1]).toContain('.bin')
    for (const [name, bytes] of Object.entries(files))
      expect(Buffer.compare(await readFile(join(root, name)), Buffer.from(bytes))).toBe(0)
    expect((await readdir(root)).length).toBe(7)
  } finally {
    await closeAndSaveVideo(launched, 'wordpad2-unknown-file').catch(() => {})
  }
})
