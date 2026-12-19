// wordpad2 fork: a picture put into the picture before it (wordpad 2d-2). The merged picture keeps
// its originals in its title `wp-layers base@base file@x,y,w,h …`, so it can be taken apart again.
import { afterAll, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { formatLayers, parseLayers } from '@wordpad2/manuscript'
import { buildExtensions } from '../src/renderer/editor/extensions'
import { buildSourceMap, spliceMarkdown } from '../src/renderer/markdown/sourceSplice'
import {
  findImage,
  setLayers,
  separateTr,
  takeOutForInto,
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
  const map = buildSourceMap(editor, editor.state.doc, source)
  return { editor, save: () => spliceMarkdown(editor, editor.state.doc, map!) }
}

function shape(editor: Editor): string[][] {
  const out: string[][] = []
  editor.state.doc.forEach((block) => {
    const row: string[] = []
    block.forEach((n) => {
      row.push(
        n.type.name === 'image'
          ? `${n.attrs.src} ${n.attrs.alt}${n.attrs.title ? ` "${n.attrs.title}"` : ''}`
          : (n.text ?? ''),
      )
    })
    out.push(row)
  })
  return out
}

const layers = {
  base: 'assets/base.png',
  items: [{ file: 'assets/x.png', x: 10, y: 20, w: 100, h: 40 }],
}

describe('the record of a merged picture', () => {
  it('opens and saves untouched, and is not shown as a tooltip', () => {
    const source = `글\n\n![그림판|200](assets/m.png "${formatLayers(layers)}")\n`
    const { editor, save } = open(source)
    const hit = findImage(editor.state.doc, 'assets/m.png')!
    expect(parseLayers(String(hit.node.attrs.title))).toEqual(layers)
    expect(editor.view.dom.querySelector('img[src]')!.hasAttribute('title')).toBe(false)
    expect(save()).toBe(source)
  })

  it('is written into the title when a picture is put in', () => {
    const { editor, save } = open('글\n\n![그림판](assets/m.png)\n')
    const hit = findImage(editor.state.doc, 'assets/m.png')!
    expect(setLayers(editor, 'assets/m.png', layers)).toBe(true)
    expect(hit).not.toBeNull()
    expect(save()).toContain(`![그림판](assets/m.png "${formatLayers(layers)}")`)
  })
})

describe('putting a picture into the one before it', () => {
  it('takes the picture out of the chapter (its own line too) and names the one before', () => {
    const { editor } = open('![가](assets/a.png)\n\n![그림판](assets/b.png)\n\n끝\n')
    const prev = takeOutForInto(editor, 'assets/b.png')
    expect(prev?.src).toBe('assets/a.png')
    expect(shape(editor)).toEqual([['assets/a.png 가'], ['끝']])
    expect(findImage(editor.state.doc, 'assets/a.png')!.pos).toBe(prev!.pos)
  })

  it('beside the one before: only the picture goes', () => {
    const { editor } = open('![가|with-text](assets/a.png)![나|with-text](assets/b.png)\n')
    expect(takeOutForInto(editor, 'assets/b.png')?.src).toBe('assets/a.png')
    expect(shape(editor)).toEqual([['assets/a.png 가|with-text']])
  })

  it('no picture before: nothing changes', () => {
    const { editor } = open('글\n\n![나](assets/b.png)\n')
    expect(takeOutForInto(editor, 'assets/b.png')).toBeNull()
    expect(shape(editor)).toEqual([['글'], ['assets/b.png 나']])
  })
})

describe('taking a merged picture apart', () => {
  it('puts back the base and the pictures put in, side by side, at the shown scale', () => {
    const { editor, save } = open(`![집|200](assets/m.png "${formatLayers(layers)}")\n`)
    const hit = findImage(editor.state.doc, 'assets/m.png')!
    // the merged picture is 400px wide, shown at 200: half size
    const tr = separateTr(editor.state, hit.pos, 400)
    expect(tr).not.toBeNull()
    editor.view.dispatch(tr!)
    expect(shape(editor)).toEqual([
      ['assets/base.png 집|200|with-text', 'assets/x.png 그림|50|with-text'],
    ])
    expect(save()).toBe('![집|200|with-text](assets/base.png)![그림|50|with-text](assets/x.png)\n')
  })

  it('a picture without a record cannot be taken apart', () => {
    const { editor } = open('![집](assets/m.png)\n')
    const hit = findImage(editor.state.doc, 'assets/m.png')!
    expect(separateTr(editor.state, hit.pos, 400)).toBeNull()
  })
})
