import { constants, copyFile, open, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, extname } from 'node:path'
import JSZip from 'jszip'
import { hasOle2Signature, openOle2Container } from '../../../../packages/compound-file/src'
import { readZipPart } from '../../../../packages/zip-gate/src'
import { appForPath } from './app-routing'
import { uniquePathIn } from './mcp/tools/document-tools'

/**
 * wordpad2 fork: a dropped file whose extension no editor knows. Its content
 * says which editor can read it; a copy with that editor's extension is made
 * beside it (the editors go by the extension), and the original stays as it is.
 */
export interface FoundFormat {
  /** the extension an editor opens, without the dot */
  ext: string
  /** the copy's bytes where they differ from the original's */
  bytes?: Uint8Array
}

const MAX_BYTES = 256 * 1024 * 1024
const MAX_TEXT_BYTES = 20 * 1024 * 1024
const MAX_PART_BYTES = 4 * 1024 * 1024

/** main part type in [Content_Types].xml → the extension; `as` replaces a template's or show's type */
const OOXML: { type: string; ext: string; as?: string }[] = [
  { type: 'wordprocessingml.document.main+xml', ext: 'docx' },
  {
    type: 'wordprocessingml.template.main+xml',
    ext: 'docx',
    as: 'wordprocessingml.document.main+xml',
  },
  { type: 'spreadsheetml.sheet.main+xml', ext: 'xlsx' },
  { type: 'spreadsheetml.template.main+xml', ext: 'xlsx', as: 'spreadsheetml.sheet.main+xml' },
  { type: 'ms-excel.sheet.macroEnabled.main+xml', ext: 'xlsm' },
  { type: 'presentationml.presentation.main+xml', ext: 'pptx' },
  {
    type: 'presentationml.slideshow.main+xml',
    ext: 'pptx',
    as: 'presentationml.presentation.main+xml',
  },
  {
    type: 'presentationml.template.main+xml',
    ext: 'pptx',
    as: 'presentationml.presentation.main+xml',
  },
  { type: 'ms-visio.drawing.main+xml', ext: 'vsdx' },
]

const MIMETYPES: Record<string, string> = {
  'application/epub+zip': 'epub',
  'application/hwp+zip': 'hwpx',
  'application/vnd.oasis.opendocument.text': 'odt',
  'application/vnd.oasis.opendocument.spreadsheet': 'ods',
}

async function zipFormat(bytes: Uint8Array): Promise<FoundFormat | null> {
  const part = async (name: string): Promise<string> =>
    Buffer.from((await readZipPart(bytes, name, MAX_PART_BYTES)) ?? []).toString('utf8')
  const mimetype = (await part('mimetype')).trim()
  if (mimetype) return mimetype in MIMETYPES ? { ext: MIMETYPES[mimetype]! } : null
  const types = await part('[Content_Types].xml')
  if (types) {
    const kind = OOXML.find(({ type }) => types.includes(type))
    if (!kind?.as) return kind ? { ext: kind.ext } : null
    // Office refuses a .docx whose main part still says "template"
    const zip = await JSZip.loadAsync(bytes)
    zip.file('[Content_Types].xml', types.replace(kind.type, kind.as))
    return {
      ext: kind.ext,
      bytes: await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }),
    }
  }
  const names = Object.keys((await JSZip.loadAsync(bytes)).files)
  if (names.includes('board.json')) return { ext: 'whiteboard' }
  if (names.some((name) => /^content\.(json|xml)$/.test(name))) return { ext: 'xmind' }
  return null
}

function ole2Format(bytes: Uint8Array): FoundFormat | null {
  const opened = openOle2Container(bytes, { maxBytes: MAX_BYTES, maxStreamBytes: MAX_BYTES })
  if (!opened.ok) return null
  const names = new Set(opened.container.streams().map((name) => name.toLowerCase()))
  if (names.has('worddocument')) return { ext: 'doc' }
  if (names.has('workbook') || names.has('book')) return { ext: 'xls' }
  if (names.has('powerpoint document')) return { ext: 'ppt' }
  if (names.has('__properties_version1.0')) return { ext: 'msg' }
  if (names.has('fileheader') && names.has('docinfo')) return { ext: 'hwp' }
  return null
}

function decodeText(bytes: Uint8Array): { text: string; utf8: boolean } | null {
  const utf16 =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? 'utf-16be'
        : null
  if (!utf16 && bytes.includes(0)) return null
  // shortcut: old Korean text is the only non-Unicode one known, add others when asked
  for (const encoding of utf16 ? [utf16] : ['utf-8', 'euc-kr']) {
    try {
      const text = new TextDecoder(encoding, { fatal: true }).decode(bytes)
      // control characters no text holds: a small binary file can decode by chance
      // eslint-disable-next-line no-control-regex
      if (/[\x01-\x08\x0e-\x1a\x1c-\x1f]/.test(text)) return null
      return { text, utf8: encoding === 'utf-8' }
    } catch {
      // not this encoding
    }
  }
  return null
}

function textFormat(bytes: Uint8Array): FoundFormat | null {
  if (bytes.length === 0 || bytes.length > MAX_TEXT_BYTES) return null
  const decoded = decodeText(bytes)
  if (!decoded) return null
  const { text, utf8 } = decoded
  if (/^\s*\{\\rtf/.test(text)) return null
  const head = text.slice(0, 4096)
  const isJson = (): boolean => {
    try {
      return typeof JSON.parse(text) === 'object'
    } catch {
      return false
    }
  }
  const ext = /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<(?:mxfile|mxGraphModel)[\s>]/.test(
    head,
  )
    ? 'drawio'
    : /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<map\s+version=/.test(head)
      ? 'mm'
      : /^\s*(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!doctype html|<html[\s>])/i.test(head)
        ? 'html'
        : /^\s*[[{]/.test(head) && isJson()
          ? /"type"\s*:\s*"excalidraw"/.test(head)
            ? 'excalidraw'
            : 'json'
          : 'txt'
  // the text editors read UTF-8 only
  return utf8 ? { ext } : { ext, bytes: Buffer.from(text, 'utf8') }
}

/** What the bytes are, as an extension an editor opens; null = nothing here opens them. */
export async function formatOf(bytes: Uint8Array): Promise<FoundFormat | null> {
  const head = Buffer.from(bytes.subarray(0, 1024)).toString('latin1')
  try {
    if (head.startsWith('PK\x03\x04')) return await zipFormat(bytes)
    if (hasOle2Signature(bytes)) return ole2Format(bytes)
  } catch {
    return null // a damaged container
  }
  if (/(?:^|[\r\n])%PDF-\d/.test(head)) return { ext: 'pdf' }
  return textFormat(bytes)
}

/** report.abc → report.docx; report.docx.bak → report.docx */
export function copyNameFor(path: string, ext: string): string {
  const stem = basename(path, extname(path))
  return extname(stem).toLowerCase() === `.${ext}` ? stem : `${stem}.${ext}`
}

export interface UnknownFilesDeps {
  /** make and open the copies? One question for the whole drop. */
  ask: (files: { from: string; to: string }[]) => Promise<boolean>
  /** where a copy goes when the original's folder cannot be written; its path */
  writeElsewhere: (fileName: string, bytes: Uint8Array) => Promise<string>
}

async function readRegularFile(path: string): Promise<Uint8Array | 'too-large' | null> {
  const file = await open(path, 'r').catch(() => null)
  if (!file) return null
  try {
    const info = await file.stat()
    if (!info.isFile()) return null
    return info.size > MAX_BYTES ? 'too-large' : await file.readFile()
  } catch {
    return null
  } finally {
    await file.close()
  }
}

/** Sort out the dropped files of unknown extensions: what to open now, and what nothing opens. */
export async function resolveUnknownFiles(
  paths: readonly string[],
  deps: UnknownFilesDeps,
): Promise<{ open: string[]; unsupported: string[] }> {
  const result: { open: string[]; unsupported: string[] } = { open: [], unsupported: [] }
  // only converted bytes are kept: a drop of large files must not stay in memory
  const copies: { path: string; to: string; bytes: Uint8Array | undefined }[] = []
  for (const path of paths) {
    const bytes = await readRegularFile(path)
    if (!bytes) continue // a folder, or gone
    const found = bytes === 'too-large' ? null : await formatOf(bytes)
    // .txt and the like: known to the router, only not to the drop list
    if (appForPath(path) && !found?.bytes) result.open.push(path)
    else if (!found || bytes === 'too-large')
      result.unsupported.push(extname(path).slice(1).toLowerCase() || basename(path))
    else
      copies.push({
        path,
        // the name it will really get beside the original
        to: basename(uniquePathIn(dirname(path), copyNameFor(path, found.ext))),
        bytes: found.bytes,
      })
  }
  result.unsupported = [...new Set(result.unsupported)]
  if (copies.length === 0) return result
  if (!(await deps.ask(copies.map(({ path, to }) => ({ from: basename(path), to }))))) return result
  for (const { path, to, bytes } of copies) {
    const beside = uniquePathIn(dirname(path), to)
    result.open.push(
      await (
        bytes
          ? writeFile(beside, bytes, { flag: 'wx' })
          : copyFile(path, beside, constants.COPYFILE_EXCL)
      ).then(
        () => beside,
        async () => deps.writeElsewhere(to, bytes ?? (await readFile(path))),
      ),
    )
  }
  return result
}
