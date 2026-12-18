// wordpad2 fork: pictures in a manuscript chapter, written the wordpad way `![name|width|wrap](assets/file)`
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { buildExtensions } from '../src/renderer/editor/extensions'
import { buildSourceMap, spliceMarkdown } from '../src/renderer/markdown/sourceSplice'
import {
  resolveImageSrc,
  setImageBaseDir,
  setImageBaseOverride,
  unresolveImageSrc,
} from '../src/renderer/editor/localImage'

const editors: Editor[] = []
afterAll(() => {
  for (const e of editors) e.destroy()
})
afterEach(() => {
  setImageBaseOverride(null)
  setImageBaseDir(null)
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

describe('a chapter picture path', () => {
  it('resolves against the manuscript folder, not the chapter folder (scenes/)', () => {
    setImageBaseDir('C:/ms/scenes')
    expect(resolveImageSrc('assets/a.png')).toBe('md-asset:///C:/ms/scenes/assets/a.png')
    setImageBaseOverride('C:/ms')
    expect(resolveImageSrc('assets/a.png')).toBe('md-asset:///C:/ms/assets/a.png')
    expect(unresolveImageSrc('md-asset:///C:/ms/assets/a.png')).toBe('assets/a.png')
    setImageBaseOverride(null)
    expect(resolveImageSrc('assets/a.png')).toBe('md-asset:///C:/ms/scenes/assets/a.png')
  })
})

describe('a wordpad picture in the editor', () => {
  it('shows at its width and wrap, and saves its name untouched', () => {
    const source =
      '가만히 ![그림판|446|with-text](assets/0d3a235e819d.png) 가만히\n\n![고양이|320](assets/b.png)\n'
    const { editor, save } = open(source)
    const imgs = [...editor.view.dom.querySelectorAll('img[src]')]
    expect(imgs).toHaveLength(2)
    expect(imgs[0]!.getAttribute('data-wrap')).toBe('with-text')
    expect(imgs[0]!.style.width).toBe('446px')
    expect(imgs[1]!.getAttribute('data-wrap')).toBeNull()
    expect(imgs[1]!.style.width).toBe('320px')
    expect(save()).toBe(source)
    editor.commands.insertContentAt(editor.state.doc.content.size, {
      type: 'paragraph',
      content: [{ type: 'text', text: '끝' }],
    })
    expect(save()).toContain('![그림판|446|with-text](assets/0d3a235e819d.png)')
  })

  it('leaves an ordinary picture as the editor draws it', () => {
    const { editor } = open('![사진](a.png)\n')
    const img = editor.view.dom.querySelector('img[src]')!
    expect(img.getAttribute('data-wrap')).toBeNull()
    expect(img.style.width).toBe('')
  })
})

describe('the manuscript folder of a chapter', () => {
  it('is the chapter path without its place inside the folder', async () => {
    const { manuscriptRootOf } = await import('../src/renderer/manuscript/useManuscriptChapters')
    expect(manuscriptRootOf('C:\\ms\\scenes\\a-1.md', 'scenes/a-1.md')).toBe('C:\\ms')
    expect(manuscriptRootOf('/home/u/ms/scenes/a.md', 'scenes/a.md')).toBe('/home/u/ms')
    expect(manuscriptRootOf('/other/a.md', 'scenes/a.md')).toBeNull()
  })
})

describe('changing a picture in a chapter', () => {
  it('writes the new width and wrap into its name, and saves only that paragraph', async () => {
    const { setImageLayout, imageAt } = await import('../src/renderer/manuscript/imageTools')
    const source = '첫 문단\n\n가만히 ![그림판|446|with-text](assets/p.png) 가만히\n\n끝 문단\n'
    const { editor, save } = open(source)
    let pos = -1
    editor.state.doc.descendants((node, at) => {
      if (node.type.name === 'image') pos = at
    })
    expect(imageAt(editor.state, pos)?.alt).toBe('그림판|446|with-text')
    expect(setImageLayout(editor, pos, { width: 200 })).toBe(true)
    expect(setImageLayout(editor, pos, { wrap: 'square-right' })).toBe(true)
    expect(save()).toBe(
      '첫 문단\n\n가만히 ![그림판|200|square-right](assets/p.png) 가만히\n\n끝 문단\n',
    )
    const img = editor.view.dom.querySelector('img[src]') as HTMLImageElement
    expect(img.style.width).toBe('200px')
    expect(img.getAttribute('data-wrap')).toBe('square-right')
    // not a picture there: nothing happens
    expect(setImageLayout(editor, 1, { width: 10 })).toBe(false)
  })
})

// wordpad2 fork: a picture redrawn in the paint window is fetched anew
describe('a redrawn picture', () => {
  it('gets ?v=N on its shown address, and the saved path stays clean', async () => {
    const { bumpImageVersion, shownImageSrc, unresolveImageSrc } =
      await import('../src/renderer/editor/localImage')
    const base = 'C:/ms'
    expect(shownImageSrc('assets/redrawn.png', base)).toBe('md-asset:///C:/ms/assets/redrawn.png')
    bumpImageVersion('assets/redrawn.png')
    bumpImageVersion('assets/redrawn.png')
    const shown = shownImageSrc('assets/redrawn.png', base)
    expect(shown).toBe('md-asset:///C:/ms/assets/redrawn.png?v=2')
    expect(unresolveImageSrc(shown, base)).toBe('assets/redrawn.png')
  })
})
