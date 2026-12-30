/**
 * wordpad2 fork: an Outlook mail (.msg) as a Word document, through the same hidden
 * window the HTML export uses. That window runs no scripts and has no network; the
 * mail's internet pictures are fetched here, only after the user said yes.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { ElectronBrowserDriver } from '../../../../packages/html2docx/src/drivers/electron'
import { fetchRemoteImage, readBodyCapped } from '@genoffice/electron-utils'
import { altChunkDocument } from '../../../docs/src/main/altchunk-document'
import { freePictures, readMail, settleRemotePictures } from './msg-mail'

/** asks whether to fetch the mail's internet pictures; their server learns of it */
export type AskRemotePictures = (count: number) => Promise<boolean>

const VIEWPORT = { width: 794, height: 1123, deviceScaleFactor: 2 }
const TIMEOUT_MS = 60_000
const PICTURE_TIMEOUT_MS = 20_000
const MAX_PICTURE_BYTES = 25 * 1024 * 1024
const MAX_PICTURES = 100

/** One picture as a data: URL, or null when it cannot be had in time. */
async function fetchPicture(url: string): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const picture = async (): Promise<string | null> => {
    const response = await fetchRemoteImage(url)
    const type = /^image\/[\w.+-]+/i.exec(response?.headers.get('content-type') ?? '')?.[0]
    if (!response?.ok || !type) return null
    const bytes = Buffer.from(await readBodyCapped(response, MAX_PICTURE_BYTES))
    return `data:${type};base64,${bytes.toString('base64')}`
  }
  try {
    return await Promise.race([
      picture().catch(() => null),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), PICTURE_TIMEOUT_MS)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

export async function convertMsgToDocx(
  source: Uint8Array,
  askRemotePictures: AskRemotePictures,
): Promise<Uint8Array> {
  const mail = readMail(source)
  const fetched = new Map<string, string>()
  const wanted = mail.remotePictures.slice(0, MAX_PICTURES)
  if (wanted.length > 0 && (await askRemotePictures(wanted.length))) {
    await Promise.all(
      wanted.map(async (url) => {
        const data = await fetchPicture(url)
        if (data) fetched.set(url, data)
      }),
    )
  }
  const page = altChunkDocument(settleRemotePictures(freePictures(mail.html), fetched))

  const [{ convertHtmlToDocx }, { ElectronBrowserDriver }, { isFileUrlOf }] = await Promise.all([
    import('../../../../packages/html2docx/src'),
    import('../../../../packages/html2docx/src/drivers/electron'),
    import('../../../../packages/html2docx/src/drivers/file-url'),
  ])
  const workDir = await mkdtemp(join(tmpdir(), 'genoffice-msg-'))
  let driver: ElectronBrowserDriver | null = null
  let watchdog: ReturnType<typeof setTimeout> | undefined
  try {
    const htmlPath = join(workDir, 'mail.html')
    await writeFile(htmlPath, page, 'utf8')
    driver = await ElectronBrowserDriver.create(VIEWPORT, {
      allowRequest: (url) => isFileUrlOf(url, htmlPath),
    })
    const { docx } = await Promise.race([
      convertHtmlToDocx({ url: pathToFileURL(htmlPath).href }, driver),
      new Promise<never>((_, reject) => {
        watchdog = setTimeout(() => {
          // a page that never yields would keep close() waiting as well
          if (driver && !driver.isWindowDestroyed()) driver.destroyNow()
          driver = null
          reject(new Error('the mail took too long to convert'))
        }, TIMEOUT_MS)
      }),
    ])
    return docx
  } finally {
    clearTimeout(watchdog)
    await driver?.close()
    await rm(workDir, { recursive: true, force: true }).catch(() => {})
  }
}
