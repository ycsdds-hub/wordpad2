// wordpad2 fork: an Outlook mail (.msg) dropped on the home screen opens as a Word copy, in the
// built app: text, table and pictures are there, nothing is fetched without a yes, and the copy saves.
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from '@playwright/test'
import JSZip from 'jszip'
import { buildMsg } from '../apps/shell/tests/fixtures-msg'
import { TINY_PNG_BASE64 } from '../packages/docx-engine/tests/helpers/build-docx'
import { launchShell, closeAndSaveVideo, waitForPageWithUrl, screenshotPath } from './helpers'

const HTML =
  '<html><body><p>안녕하세요 메일 본문</p><table border="1"><tr><td>왼쪽 칸</td><td>오른쪽 칸</td></tr></table>' +
  '<table><tr><td><a href="https://example.com/"><img src="cid:dot@x" width="60" height="60"></a></td><td>그림 옆 글</td></tr></table>' +
  '<p><img alt="멀리 있는 사진" src="http://127.0.0.1:9/far.png" width="90" height="90"></p></body></html>'

for (const answer of [1, 0]) {
  test(`a dropped mail opens as a Word copy (pictures ${answer ? 'refused' : 'asked for'})`, async () => {
    test.setTimeout(120_000)
    const root = await mkdtemp(join(tmpdir(), 'wordpad2-mail-'))
    // WORDPAD2_MSG, WORDPAD2_MSG_TEXT: try a real mail by hand (a copy of it)
    const file = process.env.WORDPAD2_MSG ?? join(root, '편지.msg')
    const text = process.env.WORDPAD2_MSG_TEXT ?? '안녕하세요 메일 본문'
    if (!process.env.WORDPAD2_MSG) {
      await writeFile(
        file,
        buildMsg({
          strings: { '0037': '여행 소식', '0C1A': '김철수' },
          streams: { '10130102': Buffer.from(HTML, 'utf8') },
          attachments: [
            {
              name: 'dot.png',
              mime: 'image/png',
              id: 'dot@x',
              data: Buffer.from(TINY_PNG_BASE64, 'base64'),
            },
          ],
        }),
      )
    }
    const original = await readFile(file)
    const saved = join(root, '저장.docx')
    const launched = await launchShell({
      onboardingSeen: true,
      lang: 'ko',
      videoDir: 'wordpad2-open-mail',
    })
    try {
      await launched.app.evaluate(
        ({ dialog }, { answer, saved }) => {
          const asked: string[] = []
          ;(globalThis as unknown as { __asked: string[] }).__asked = asked
          dialog.showMessageBox = (async (...args: unknown[]) => {
            asked.push((args.at(-1) as { detail?: string }).detail ?? '')
            return { response: answer, checkboxChecked: false }
          }) as typeof dialog.showMessageBox
          dialog.showSaveDialog = (async () => ({
            canceled: false,
            filePath: saved,
          })) as typeof dialog.showSaveDialog
        },
        { answer, saved },
      )
      const home = launched.page
      await home.waitForFunction(() => (document.body?.innerText ?? '').trim().length > 0)
      await home.waitForTimeout(800)
      const cdp = await home.context().newCDPSession(home)
      const data = { items: [], files: [file], dragOperationsMask: 1 }
      for (const type of ['dragEnter', 'dragOver', 'drop'] as const)
        await cdp.send('Input.dispatchDragEvent', { type, x: 500, y: 400, data })

      const page = await waitForPageWithUrl(launched.app, '/docs/')
      const editor = page.locator('.ProseMirror').first()
      await expect(editor).toContainText(text, { timeout: 60_000 })
      const asked = await launched.app.evaluate(
        () => (globalThis as unknown as { __asked: string[] }).__asked,
      )
      if (!process.env.WORDPAD2_MSG) expect(asked.length).toBe(1)
      await page.screenshot({ path: screenshotPath(`wordpad2-open-mail-${answer}`) })

      await editor.getByText(text).last().click()
      await page.keyboard.press('End')
      await page.keyboard.type('고침')
      await page.keyboard.press('Control+s')
      const xml = async (): Promise<string> => {
        const zip = await JSZip.loadAsync(await readFile(saved).catch(() => new Uint8Array()))
        return zip.file('word/document.xml')!.async('string')
      }
      await expect.poll(() => xml().catch(() => ''), { timeout: 20_000 }).toContain('고침')
      const document = await xml()
      console.log('PICTURES', document.split('<a:blip').length - 1)
      if (!process.env.WORDPAD2_MSG) {
        for (const part of [
          '여행 소식',
          '김철수',
          '왼쪽 칸',
          '오른쪽 칸',
          '그림 옆 글',
          '멀리 있는 사진',
        ])
          expect(document).toContain(part)
        expect(document).toContain('<w:tbl>')
        expect(document.split('<a:blip').length - 1).toBe(1)
      }
      expect((await readFile(file)).equals(original)).toBe(true)
    } finally {
      await closeAndSaveVideo(launched, 'wordpad2-open-mail')
    }
  })
}
