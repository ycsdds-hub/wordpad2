// wordpad2 fork: a Word file read into chapters
import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  buildBlankDocx,
  generateTableModelXml,
  parseDocx,
  saveDocx,
  type SaveBlock,
} from '@genoffice/docx-engine'
import { MemoryStore, parseImageAlt, type Manifest } from '@wordpad2/manuscript'
import { addPartWith } from '../src/renderer/manuscript/session'

vi.mock('../src/renderer/manuscript/pastePictures', () => ({
  asPng: async () => ({ png: new Uint8Array([1]), width: 200, height: 100 }),
}))
const { readDocx, writeChapters } = await import('../src/renderer/manuscript/importDocx')

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAE0lEQVR4nGP4z8DAwPAfgv8zAAAd8QP9viLjhgAAAABJRU5ErkJggg=='
const p = (...runs: object[]): SaveBlock =>
  ({ kind: 'generated', block: { type: 'paragraph', runs } }) as SaveBlock
const h = (level: number, text: string): SaveBlock =>
  ({ kind: 'generated', block: { type: 'heading', level, runs: [{ text }] } }) as SaveBlock
const li = (kind: string, ilvl: number, text: string): SaveBlock =>
  ({
    kind: 'generated',
    block: {
      type: 'listItem',
      list: { kind, numId: kind === 'bullet' ? '1' : '2', ilvl },
      runs: [{ text }],
    },
  }) as SaveBlock

let blank: Uint8Array
beforeAll(async () => {
  blank = await buildBlankDocx()
})
const docx = async (blocks: SaveBlock[], options = {}) =>
  saveDocx(await parseDocx(blank), blocks, options)
async function chapters(blocks: SaveBlock[], options = {}) {
  const store = new MemoryStore()
  const read = await readDocx(await docx(blocks, options), '책')
  return { store, read, out: await writeChapters(store, read) }
}

describe('a Word file as chapters', () => {
  it('begins a chapter at each heading of the highest level used more than once', async () => {
    const titles = async (blocks: SaveBlock[]) => (await chapters(blocks)).out.map((c) => c.title)
    const text = p({ text: '글' })
    expect(await titles([text, h(1, '하나'), text, h(2, '작은'), text, h(1, '둘'), text])).toEqual([
      '책',
      '하나',
      '둘',
    ])
    // a book title over its chapters leaves no empty chapter
    expect(await titles([h(1, '책 이름'), h(2, '하나'), text, h(2, '둘'), text])).toEqual([
      '하나',
      '둘',
    ])
    expect(await titles([text])).toEqual(['책'])
    expect(await titles([])).toEqual(['책'])
  })

  it('reads a heading as one when its style numbers it', async () => {
    const numbered = (text: string): SaveBlock => ({
      kind: 'xml',
      xml: `<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`,
    })
    const { out } = await chapters([
      numbered('하나'),
      p({ text: '글' }),
      numbered('둘'),
      li('bullet', 0, 'a'),
    ])
    expect(out.map((c) => c.title)).toEqual(['하나', '둘'])
  })

  it('keeps headings below, marks, links and line breaks', async () => {
    const { out } = await chapters([
      h(1, '가'),
      h(3, '소제목'),
      p(
        { text: '앞 ' },
        { text: '굵', bold: true },
        { text: '게 ', bold: true },
        { text: '뒤*별' },
      ),
      p({ text: '첫 줄\n둘째 줄' }),
      p({ text: '누리', link: { href: 'https://example.com/' } }),
      h(1, '나'),
    ])
    expect(out[0]!.markdown).toContain('### 소제목')
    expect(out[0]!.markdown).toContain('앞 **굵게** 뒤\\*별')
    expect(out[0]!.markdown).toMatch(/첫 줄( {2}|\\)\n둘째 줄/)
    expect(out[0]!.markdown).toContain('[누리](https://example.com/)')
    expect(out[1]).toEqual({ title: '나', markdown: '' })
  })

  it('nests lists, and starts a new one when the kind changes', async () => {
    const { read } = await chapters([
      li('bullet', 0, 'a'),
      li('bullet', 1, 'b'),
      li('bullet', 0, 'c'),
      li('ordered', 0, 'd'),
    ])
    const [bullets, numbers] = read.chapters[0]!.content
    expect(bullets!.type).toBe('bulletList')
    expect(bullets!.content).toHaveLength(2)
    expect(bullets!.content![0]!.content![1]!.type).toBe('bulletList')
    expect(numbers!.type).toBe('orderedList')
  })

  it('writes tables, with joined cells left empty', async () => {
    const xml = generateTableModelXml({
      rows: [
        [{ paras: ['가'] }, { paras: ['나'] }, { paras: ['다'] }],
        [{ paras: ['넓은'], colSpan: 2 }, { paras: ['위', '아래'] }],
      ],
    })
    const { out } = await chapters([{ kind: 'xml', xml }])
    const rows = out[0]!.markdown
      .trim()
      .split('\n')
      .map((r) => r.replace(/ +/g, ' '))
    expect(rows[0]).toBe('| 가 | 나 | 다 |')
    expect(rows[2]).toMatch(/^\| 넓은 \| \| 위.*아래 \|$/)
  })

  it('numbers the notes of each chapter from one', async () => {
    const ref = (id: string) => ({ text: '', noteRef: { kind: 'footnote', id } })
    const { out } = await chapters(
      [h(1, '가'), p({ text: '글' }, ref('1')), h(1, '나'), p({ text: '글' }, ref('2'))],
      {
        footnotes: [
          { id: '1', text: '첫 각주' },
          { id: '2', text: '둘째 각주' },
        ],
      },
    )
    expect(out.map((c) => c.markdown)).toEqual([
      '글[^1]\n\n[^1]: 첫 각주\n',
      '글[^1]\n\n[^1]: 둘째 각주\n',
    ])
  })

  it('saves a picture once, with its width and wrap in its name', async () => {
    const image = { base64: PNG, mime: 'image/png', widthPx: 80, heightPx: 40, wrap: 'square-left' }
    const block = { kind: 'image', image } as SaveBlock
    const { store, out, read } = await chapters([block, p({ text: '사이' }), block])
    const names = [...out[0]!.markdown.matchAll(/!\[([^\]]*)\]\((assets\/[^)]+)\)/g)]
    expect(names).toHaveLength(2)
    expect(names[0]![2]).toBe(names[1]![2])
    expect(parseImageAlt(names[0]![1])).toMatchObject({ width: 80, wrap: 'square-left' })
    expect(store.files.has('assets.json')).toBe(true)
    expect(read.lost.pictures).toBe(0)
  })

  it('refuses what is not a Word file', async () => {
    await expect(readDocx(new TextEncoder().encode('글'), '책')).rejects.toThrow()
  })
})

describe('the new part', () => {
  const manifest = { format: 'wordpad/1', title: 't', tree: [] } as unknown as Manifest
  const parts = [
    { title: '하나', markdown: '글\n' },
    { title: '둘', markdown: '' },
  ]
  it('comes last, with a file for each chapter', async () => {
    const store = new MemoryStore()
    const { manifest: next, first } = await addPartWith(store, manifest, '책', parts)
    expect(next.tree).toMatchObject([
      { title: '책', children: [{ title: '하나' }, { title: '둘' }] },
    ])
    expect(await store.read(first!.file)).toBe('글\n')
  })
  it('leaves no files behind when the outline cannot be written', async () => {
    const store = new MemoryStore()
    const write = store.write.bind(store)
    store.write = async (path, text) => {
      if (path === 'wordpad.json') throw new Error('full')
      await write(path, text)
    }
    await expect(addPartWith(store, manifest, '책', parts)).rejects.toThrow('full')
    expect(store.files.size).toBe(0)
  })
})
