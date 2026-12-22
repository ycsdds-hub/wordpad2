// wordpad2 fork: pasting pictures into a manuscript chapter (wordpad 2d): saved in assets/ and
// assets.json, placed on their own line or beside the picture before, rows shrunk to fit
import { afterAll, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { ASSETS_FILE, MemoryStore, parseAssets } from '@wordpad2/manuscript'
import { buildExtensions } from '../src/renderer/editor/extensions'
import { savePastedPicture } from '../src/renderer/manuscript/drawings'
import {
  besideTr,
  findImage,
  imageGapKey,
  makeOwnLine,
  placePasted,
  shrinkRow,
  unshrinkRow,
} from '../src/renderer/manuscript/pasteImages'

const editors: Editor[] = []
afterAll(() => {
  for (const e of editors) e.destroy()
})

function open(source: string) {
  const editor = new Editor({
    extensions: buildExtensions({
      slashController: {
        onOpen: () => {},
        onUpdate: () => {},
        onKeyDown: () => false,
        onClose: () => {},
      },
      slashItems: () => [],
    }),
    content: '',
  })
  editors.push(editor)
  editor.commands.setContent(source, { contentType: 'markdown' })
  return editor
}

/** each paragraph as a list of its pieces: text, or `src alt` for a picture */
function shape(editor: Editor): string[][] {
  const out: string[][] = []
  editor.state.doc.forEach((block) => {
    const row: string[] = []
    block.forEach((n) => {
      row.push(n.type.name === 'image' ? `${n.attrs.src} ${n.attrs.alt}` : (n.text ?? ''))
    })
    out.push(row)
  })
  return out
}

const at = (editor: Editor, pos: number) =>
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)))

describe('saving a pasted picture', () => {
  it('keeps the original as "그림 N" and makes a "그림판 N" PNG copy that the chapter shows', async () => {
    const store = new MemoryStore('t')
    const jpg = new Uint8Array([255, 216, 1])
    const png = new Uint8Array([137, 80, 78, 71, 2])
    const file = await savePastedPicture(store, { bytes: jpg, kind: 'jpg' }, png, {
      width: 40,
      height: 30,
    })
    const parsed = parseAssets(await store.read(ASSETS_FILE))
    if (!parsed.ok) throw new Error(parsed.error)
    const list = parsed.list.assets
    expect(list.map((a) => [a.name, a.file.split('.').pop(), a.width, a.height, a.kind])).toEqual([
      ['그림 1', 'jpg', 40, 30, undefined],
      ['그림판 1', 'png', 40, 30, 'drawing'],
    ])
    expect(file).toBe(list[1]!.file)
    expect(await store.readBytes(list[0]!.file)).toEqual(jpg)
    expect(await store.readBytes(file)).toEqual(png)
  })

  it('two quick pastes keep both entries', async () => {
    const store = new MemoryStore('t')
    const b = { bytes: new Uint8Array([1]), kind: 'png' as const }
    const size = { width: 1, height: 1 }
    await Promise.all([
      savePastedPicture(store, b, b.bytes, size),
      savePastedPicture(store, b, b.bytes, size),
    ])
    const parsed = parseAssets(await store.read(ASSETS_FILE))
    if (!parsed.ok) throw new Error(parsed.error)
    expect(parsed.list.assets.map((a) => a.name).sort()).toEqual([
      '그림 1',
      '그림 2',
      '그림판 1',
      '그림판 2',
    ])
  })
})

describe('placing a pasted picture', () => {
  it('in text: on a line of its own, cursor right after it', () => {
    const editor = open('앞글 뒷글\n')
    at(editor, 3)
    expect(placePasted(editor, 'assets/a.png', { place: 'beside', overflow: 'wrap' })).toBe(true)
    expect(shape(editor)).toEqual([['앞글'], ['assets/a.png 그림판'], [' 뒷글']])
    const hit = findImage(editor.state.doc, 'assets/a.png')!
    expect(editor.state.selection.from).toBe(hit.pos + 1)
  })

  it('beside: a second paste goes next to the first, both in the line like letters', () => {
    const editor = open('글\n')
    at(editor, 2)
    const prefs = { place: 'beside', overflow: 'wrap' } as const
    placePasted(editor, 'assets/a.png', prefs)
    placePasted(editor, 'assets/b.png', prefs)
    expect(shape(editor)).toContainEqual([
      'assets/a.png 그림판|with-text',
      'assets/b.png 그림판|with-text',
    ])
  })

  it('own-line: every paste gets its own line', () => {
    const editor = open('글\n')
    at(editor, 2)
    const prefs = { place: 'own-line', overflow: 'wrap' } as const
    placePasted(editor, 'assets/a.png', prefs)
    placePasted(editor, 'assets/b.png', prefs)
    const rows = shape(editor).filter((r) => r.some((x) => x.startsWith('assets/')))
    expect(rows).toEqual([['assets/a.png 그림판'], ['assets/b.png 그림판']])
  })

  it('a picture width and wrap already in the name stay when it goes beside', () => {
    const editor = open('![집|120](assets/a.png)\n\n![그림판](assets/b.png)\n')
    const b = findImage(editor.state.doc, 'assets/b.png')!
    const tr = besideTr(editor.state, b.pos)
    expect(tr).not.toBeNull()
    editor.view.dispatch(tr!)
    expect(shape(editor)).toContainEqual([
      'assets/a.png 집|120|with-text',
      'assets/b.png 그림판|with-text',
    ])
  })

  it('no picture before: beside is not possible', () => {
    const editor = open('글\n\n![그림판](assets/b.png)\n')
    const b = findImage(editor.state.doc, 'assets/b.png')!
    expect(besideTr(editor.state, b.pos)).toBeNull()
  })

  it('new line: the picture goes back to taking its own line', () => {
    const editor = open('![그림판|with-text](assets/a.png)\n')
    makeOwnLine(editor, 'assets/a.png')
    expect(shape(editor)).toEqual([['assets/a.png 그림판']])
  })
})

describe('a row too wide', () => {
  it('shrinks every picture of the row by the same ratio, and grows back on "다음 줄로"', () => {
    const editor = open('![가|300|with-text](assets/a.png)![나|300|with-text](assets/b.png)\n')
    const a = findImage(editor.state.doc, 'assets/a.png')!
    shrinkRow(editor, a.pos, 400)
    const [row] = shape(editor)
    const widths = row!.map((x) => Number(x.split('|')[1]))
    expect(widths[0]).toBe(widths[1])
    expect(widths[0]! * 2).toBeLessThanOrEqual(400)
    unshrinkRow(editor, 'assets/a.png')
    expect(shape(editor)).toEqual([
      ['assets/a.png 가|300|with-text', 'assets/b.png 나|300|with-text'],
    ])
  })

  it('a row that fits is left alone', () => {
    const editor = open('![가|100|with-text](assets/a.png)![나|100|with-text](assets/b.png)\n')
    const a = findImage(editor.state.doc, 'assets/a.png')!
    shrinkRow(editor, a.pos, 400)
    expect(shape(editor)[0]).toEqual([
      'assets/a.png 가|100|with-text',
      'assets/b.png 나|100|with-text',
    ])
  })
})

describe('Backspace and Delete between two pictures', () => {
  const A = 'assets/a.png'
  const B = 'assets/b.png'
  /** two pictures with two empty lines between them, the cursor in the first empty line */
  function gap() {
    const editor = open(`![a](${A})\n\n![b](${B})\n`)
    const a = findImage(editor.state.doc, A)!
    const after = a.pos + a.node.nodeSize + 1
    const empty = () => editor.schema.nodes.paragraph!.create()
    const tr = editor.state.tr.insert(after, [empty(), empty()])
    editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)))
    expect(shape(editor)).toEqual([[`${A} a`], [], [], [`${B} b`]])
    return editor
  }
  const press = (editor: Editor, key: 'Backspace' | 'Delete') => {
    const tr = imageGapKey(editor.state, key)
    expect(tr).not.toBeNull()
    editor.view.dispatch(tr!)
  }

  it.each([
    ['Backspace', B],
    ['Delete', A],
  ] as const)('%s: empty lines go, then side by side, then one picture goes', (key, left) => {
    const editor = gap()
    press(editor, key)
    expect(shape(editor)).toEqual([[`${A} a`], [`${B} b`]])
    press(editor, key)
    expect(shape(editor)).toEqual([[`${A} a|with-text`, `${B} b|with-text`]])
    const { $from } = editor.state.selection
    expect([$from.nodeBefore?.attrs.src, $from.nodeAfter?.attrs.src]).toEqual([A, B])
    press(editor, key)
    expect(shape(editor)).toEqual([[`${left} ${left === A ? 'a' : 'b'}|with-text`]])
  })

  it('stays out of the way away from pictures, and with a picture on one side only', () => {
    const editor = open(`글\n\n![a](${A})\n\n글2\n`)
    const at = (pos: number) =>
      editor.view.dispatch(
        editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos)),
      )
    const none = () => {
      expect(imageGapKey(editor.state, 'Backspace')).toBeNull()
      expect(imageGapKey(editor.state, 'Delete')).toBeNull()
    }
    at(2)
    none()
    const a = findImage(editor.state.doc, A)!
    const after = a.pos + a.node.nodeSize + 1
    editor.view.dispatch(editor.state.tr.insert(after, editor.schema.nodes.paragraph!.create()))
    at(after + 1)
    none()
  })
})
