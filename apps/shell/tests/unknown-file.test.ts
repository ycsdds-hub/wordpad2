import { mkdtemp, readFile, readdir, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import JSZip from 'jszip'
import { copyNameFor, formatOf, resolveUnknownFiles } from '../src/main/unknown-file'
import { handleDroppedFiles } from '../src/main/dropped-files'
import { buildMsg } from './fixtures-msg'

const utf8 = (text: string): Uint8Array => Buffer.from(text, 'utf8')
async function zip(files: Record<string, string>): Promise<Uint8Array> {
  const made = new JSZip()
  for (const [name, text] of Object.entries(files)) made.file(name, text)
  return made.generateAsync({ type: 'uint8array' })
}
const ooxml = (type: string): Promise<Uint8Array> =>
  zip({
    '[Content_Types].xml': `<Types><Override PartName="/x" ContentType="application/vnd.${type}.main+xml"/></Types>`,
    'word/document.xml': '<x/>',
  })
const extOf = async (bytes: Uint8Array): Promise<string | undefined> => (await formatOf(bytes))?.ext

describe('formatOf', () => {
  it('knows the packages by their parts', async () => {
    const office = 'openxmlformats-officedocument.'
    expect(await extOf(await ooxml(`${office}wordprocessingml.document`))).toBe('docx')
    expect(await extOf(await ooxml(`${office}spreadsheetml.sheet`))).toBe('xlsx')
    expect(await extOf(await ooxml('ms-excel.sheet.macroEnabled'))).toBe('xlsm')
    expect(await extOf(await ooxml(`${office}presentationml.presentation`))).toBe('pptx')
    expect(await extOf(await ooxml('ms-visio.drawing'))).toBe('vsdx')
    expect(await extOf(await zip({ mimetype: 'application/hwp+zip' }))).toBe('hwpx')
    expect(await extOf(await zip({ mimetype: 'application/epub+zip' }))).toBe('epub')
    expect(await extOf(await zip({ 'content.json': '[]' }))).toBe('xmind')
    expect(await extOf(await zip({ 'board.json': '{}' }))).toBe('whiteboard')
    expect(await formatOf(await zip({ 'photo.txt': 'x' }))).toBeNull()
    const odp = { mimetype: 'application/vnd.oasis.opendocument.presentation', 'content.xml': 'x' }
    expect(await formatOf(await zip(odp))).toBeNull()
    expect(await extOf(await zip({ 'a.pdf': '%PDF-1.7', 'content.json': '[]' }))).toBe('xmind')
    // a macro document cannot be a plain .docx
    expect(await formatOf(await ooxml('ms-word.document.macroEnabled'))).toBeNull()
  })

  it('turns a template into a document, so Office opens the copy', async () => {
    const found = await formatOf(
      await ooxml('openxmlformats-officedocument.wordprocessingml.template'),
    )
    expect(found?.ext).toBe('docx')
    const made = await JSZip.loadAsync(found!.bytes!)
    expect(await made.file('[Content_Types].xml')!.async('string')).toContain(
      'wordprocessingml.document.main+xml',
    )
    expect(made.file('word/document.xml')).not.toBeNull()
  })

  it('knows old Office files, mails and the text formats', async () => {
    const doc = join(__dirname, '../../../packages/doc-engine/tests/fixtures/legacy.doc')
    const real = await readFile(doc).catch(() => null)
    if (real) expect(await extOf(real)).toBe('doc')
    expect(await extOf(buildMsg({ strings: { '1000': 'x' } }))).toBe('msg')
    expect(await extOf(utf8('%PDF-1.7\n'))).toBe('pdf')
    expect(await extOf(utf8('it says %PDF-1.7 here'))).toBe('txt')
    expect(await extOf(utf8('<?xml version="1.0"?>\n<mxfile host="x">'))).toBe('drawio')
    expect(await extOf(utf8('<map version="1.0.1"><node/></map>'))).toBe('mm')
    expect(await extOf(utf8('\ufeff<!DOCTYPE html><p>x'))).toBe('html')
    expect(await extOf(utf8('{"type": "excalidraw", "elements": []}'))).toBe('excalidraw')
    expect(await extOf(utf8('{"a": 1}'))).toBe('json')
    expect(await extOf(utf8('{not json'))).toBe('txt')
    expect(await formatOf(utf8('{\\rtf1 x}'))).toBeNull()
  })

  it('makes other text encodings UTF-8 and leaves binary files alone', async () => {
    const korean = await formatOf(Uint8Array.from([0xb0, 0xa1, 0xb3, 0xaa])) // 가나 in CP949
    expect(korean && Buffer.from(korean.bytes!).toString('utf8')).toBe('가나')
    const wide = await formatOf(Buffer.from('\ufeff가나', 'utf16le'))
    expect(wide && Buffer.from(wide.bytes!).toString('utf8')).toBe('가나')
    expect(await formatOf(Uint8Array.from([0x4d, 0x5a, 0x00, 0x01]))).toBeNull()
    expect(await formatOf(Uint8Array.from([0x41, 0x02, 0x42]))).toBeNull()
    expect(await formatOf(new Uint8Array(0))).toBeNull()
    expect(await formatOf(Buffer.from('PK\x03\x04 broken', 'latin1'))).toBeNull()
  })
})

describe('resolveUnknownFiles', () => {
  let dir = ''
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'wordpad2-unknown-'))
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))
  const deps = (yes = true) => ({
    ask: vi.fn(async () => yes),
    writeElsewhere: vi.fn(async (name: string) => `elsewhere/${name}`),
  })
  const put = async (name: string, bytes: Uint8Array): Promise<string> => {
    await writeFile(join(dir, name), bytes)
    return join(dir, name)
  }

  it('asks once and makes free-named copies beside the originals', async () => {
    const pdf = await put('보고서.abc', utf8('%PDF-1.7'))
    const page = await put('page', utf8('<html></html>'))
    await put('보고서.pdf', utf8('already here'))
    const d = deps()
    const result = await resolveUnknownFiles([pdf, page], d)
    expect(d.ask).toHaveBeenCalledExactlyOnceWith([
      { from: '보고서.abc', to: '보고서-2.pdf' },
      { from: 'page', to: 'page.html' },
    ])
    expect(result).toEqual({
      open: [join(dir, '보고서-2.pdf'), join(dir, 'page.html')],
      unsupported: [],
    })
    expect(await readFile(join(dir, '보고서.pdf'), 'utf8')).toBe('already here')
    expect(await readFile(pdf, 'utf8')).toBe('%PDF-1.7')
  })

  it('makes nothing on a no, names what nothing opens, and passes folders by', async () => {
    const pdf = await put('a.abc', utf8('%PDF-1.7'))
    const exe = await put('b.exe', Uint8Array.from([0x4d, 0x5a, 0x00]))
    await mkdir(join(dir, 'folder.x'))
    const result = await resolveUnknownFiles(
      [pdf, exe, join(dir, 'folder.x'), join(dir, 'gone.y')],
      deps(false),
    )
    expect(result).toEqual({ open: [], unsupported: ['exe'] })
    expect((await readdir(dir)).sort()).toEqual(['a.abc', 'b.exe', 'folder.x'])
  })

  it('opens a UTF-8 .txt itself, and an older one as a UTF-8 copy', async () => {
    const d = deps()
    const plain = await put('a.txt', utf8('가'))
    const old = await put('b.txt', Uint8Array.from([0xb0, 0xa1]))
    const { open } = await resolveUnknownFiles([plain, old], d)
    expect(open).toEqual([plain, join(dir, 'b-2.txt')])
    expect(await readFile(open[1]!, 'utf8')).toBe('가')
  })

  it('writes elsewhere when the copy cannot be made beside the original', async () => {
    // one letter more than a file name may have
    const stem = 'a'.repeat(251)
    const page = await put(`${stem}.abc`, utf8('<html></html>'))
    const d = deps()
    expect((await resolveUnknownFiles([page], d)).open).toEqual([`elsewhere/${stem}.html`])
    expect(d.writeElsewhere).toHaveBeenCalledWith(`${stem}.html`, Buffer.from('<html></html>'))
  })

  it('names the copy after the original', () => {
    expect(copyNameFor('C:/x/a.abc', 'docx')).toBe('a.docx')
    expect(copyNameFor('C:/x/report.docx.bak', 'docx')).toBe('report.docx')
    expect(copyNameFor('/x/.gitignore', 'txt')).toBe('.gitignore.txt')
  })
})

it('a drop opens the resolved files with the known ones and warns about the rest', async () => {
  const openPaths = vi.fn(async () => true)
  const showWarning = vi.fn()
  await handleDroppedFiles(['/a.docx', '/b.abc', '/c.exe'], {
    openDocumentPath: () => true,
    openPaths,
    revealShellWindow: () => {},
    showWarning,
    unsupportedMessage: (exts) => exts.join(),
    skillSourceOf: async () => undefined,
    importSkills: () => {},
    noSkillsFound: () => {},
    resolveUnknown: async (paths) => {
      expect(paths).toEqual(['/b.abc', '/c.exe'])
      return { open: ['/b.pdf'], unsupported: ['exe'] }
    },
  })
  expect(openPaths).toHaveBeenCalledWith(['/a.docx', '/b.pdf'])
  expect(showWarning).toHaveBeenCalledExactlyOnceWith('exe')
})
