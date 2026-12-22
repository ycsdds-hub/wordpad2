// wordpad2 fork: tracked changes in a manuscript chapter
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { buildExtensions } from '../src/renderer/editor/extensions'
import { buildPrintHtml } from '../src/renderer/export/printHtml'
import { buildSourceMap, spliceMarkdown } from '../src/renderer/markdown/sourceSplice'
import { readChangeTagsOf, setChapterPath } from '../src/renderer/manuscript/changeTags'
import {
  acceptedText,
  changeRanges,
  goToChange,
  resolveAll,
  resolveHere,
  trackChangesPlugin,
} from '../src/renderer/manuscript/trackChanges'
import { plainText } from '../src/renderer/manuscript/tools'

let editor: Editor
const CHAPTER = 'C:/m/scenes/a.md'
function open(markdown: string, { path = CHAPTER, tracking = true } = {}): void {
  readChangeTagsOf(path)
  editor
    .chain()
    .setMeta('addToHistory', false)
    .setContent(markdown, { contentType: 'markdown' })
    .setTextSelection(1)
    .run()
  if (tracking) editor.registerPlugin(trackChangesPlugin())
}
// an empty paragraph the editor keeps after a heading or a list
const md = () => editor.getMarkdown().trimEnd()
const type = (text: string) => {
  for (const ch of text) editor.view.dispatch(editor.state.tr.insertText(ch))
}
const select = (from: number, to = from) =>
  editor.view.dispatch(
    editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)),
  )
const backspace = () => {
  const { from } = editor.state.selection
  editor.view.dispatch(editor.state.tr.delete(from - 1, from))
}

beforeEach(() => {
  setChapterPath(CHAPTER)
  editor = new Editor({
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
})
afterEach(() => {
  editor.destroy()
  readChangeTagsOf(null)
})

describe('in the file', () => {
  it.each([
    '가 <ins>넣은</ins> 나 <del>지운 </del>끝',
    '<ins>**굵게** 글</ins>과 **앞<del>뒤</del>**',
    '<del>![그림](assets/a.png)</del> 뒤',
    '<del>문단 하나</del>\n\n## 제목 <ins>둘</ins>',
    '- 가<ins> 나</ins>',
    '<ins>A &amp; B</ins>',
    '~~취소선~~ <del>지움</del>',
  ])('keeps %s', (text) => {
    open(text)
    expect(changeRanges(editor.state.doc).length).toBeGreaterThan(0)
    const saved = md()
    open(saved, { tracking: false })
    expect(md()).toBe(saved)
    expect(saved.replaceAll('&amp;', '&')).toBe(
      text.replaceAll('&amp;', '&').replace('**앞<del>뒤</del>**', '**앞**<del>**뒤**</del>'),
    )
  })

  it('reads the tags in a chapter only: elsewhere <del> is a strikethrough', () => {
    open('<del>가</del> <ins>나</ins>', { path: 'C:/other.md', tracking: false })
    expect(changeRanges(editor.state.doc)).toEqual([])
    expect(md()).toBe('~~가~~ 나')
  })

  it('writes the changed paragraph only', () => {
    const source = '첫째   줄\n\n* 둘째 <ins>말</ins>\n'
    open(source)
    const map = buildSourceMap(editor, editor.state.doc, source)!
    expect(spliceMarkdown(editor, editor.state.doc, map)).toBe(source)
    select(1)
    type('아')
    expect(spliceMarkdown(editor, editor.state.doc, map)).toContain('* 둘째 <ins>말</ins>\n')
  })

  it('does not touch private-use letters of the document', () => {
    open('가\ue000나 <ins>다</ins>')
    expect(md()).toBe('가\ue000나 <ins>다</ins>')
  })
})

describe('tracking', () => {
  it('marks added text, keeps deleted text, with the caret before it', () => {
    open('나는 갔다')
    select(3)
    type('도')
    select(7)
    backspace()
    backspace()
    expect(md()).toBe('나는<ins>도</ins> <del>갔다</del>')
    type('왔')
    expect(md()).toBe('나는<ins>도</ins> <ins>왔</ins><del>갔다</del>')
  })

  it('typing over a selection goes on after the new text', () => {
    open('옛 글')
    select(1, 2)
    type('새로')
    expect(md()).toBe('<del>옛</del><ins>새로</ins> 글')
  })

  it('really deletes what was added while tracking, and code blocks, which take no mark', () => {
    open('가')
    select(2)
    type('나다')
    backspace()
    expect(md()).toBe('가<ins>나</ins>')
    open('```\ncode\n```', { tracking: false })
    select(5)
    backspace()
    expect(md()).toBe('```\ncod\n```')
  })

  it('undoes an edit and its marks in one step', () => {
    open('가나')
    select(3)
    backspace()
    expect(md()).toBe('가<del>나</del>')
    editor.commands.undo()
    expect(md()).toBe('가나')
  })

  it('keeps a deleted selection over paragraphs, and a deleted picture', () => {
    open('하나\n\n둘 ![](assets/a.png) 셋')
    editor.commands.selectAll()
    editor.commands.deleteSelection()
    expect(md()).toBe('<del>하나</del>\n\n<del>둘 ![](assets/a.png) 셋</del>')
    resolveAll(editor, false)
    expect(md()).toBe('하나\n\n둘 ![](assets/a.png) 셋')
  })

  it('does not track a new size of a picture', () => {
    open('![a](assets/a.png)')
    const node = editor.state.doc.nodeAt(1)!
    editor.view.dispatch(editor.state.tr.setNodeMarkup(1, undefined, { ...node.attrs, alt: 'b' }))
    expect(md()).toBe('![b](assets/a.png)')
  })

  it('does not track a document loaded over it', () => {
    open('가')
    open('나', { tracking: false })
    expect(md()).toBe('나')
  })
})

describe('review', () => {
  const text = '나는 <del>어제 </del><ins>오늘 </ins>갔다\n\n<del>끝</del>'
  it('accept all is the new text, reject all the old', () => {
    open(text)
    resolveAll(editor, true)
    expect(md()).toBe('나는 오늘 갔다')
    open(text, { tracking: false })
    resolveAll(editor, false)
    expect(md()).toBe('나는 어제 갔다\n\n끝')
  })

  it('goes round, and settles one', () => {
    open('가<ins>나</ins>다<del>라</del>')
    goToChange(editor, 1)
    expect(editor.state.selection).toMatchObject({ from: 2, to: 3 })
    resolveHere(editor, false)
    expect(md()).toBe('가다<del>라</del>')
    expect(editor.state.selection).toMatchObject({ from: 3, to: 4 })
    goToChange(editor, 1)
    expect(editor.state.selection).toMatchObject({ from: 3, to: 4 })
  })

  it('counts and prints without the deleted text', () => {
    open(text)
    expect(acceptedText(editor)).toBe('나는 오늘 갔다')
    expect(plainText(text)).toBe('나는 오늘 갔다')
    const html = buildPrintHtml(editor.view.dom, 't').split('<body')[1]!
    expect(html).toContain('오늘')
    expect(html).not.toMatch(/어제|끝|<ins|<del/)
  })
})
