// wordpad2 fork: snippets and autocorrect in a manuscript chapter
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { DEFAULT_QUICK_CORRECT } from '@wordpad2/manuscript'
import { buildExtensions } from '../src/renderer/editor/extensions'
import { tabKeyPlugin } from '../src/renderer/manuscript/tabKey'
import {
  saveWritingPrefs,
  snippetSource,
  writingKeysPlugin,
} from '../src/renderer/manuscript/writingKeys'

const editors: Editor[] = []
afterAll(() => {
  for (const e of editors) e.destroy()
})
beforeEach(() => {
  localStorage.clear()
  snippetSource.current = [
    { trigger: ';주', text: '주인공 <김하늘>' },
    { trigger: ';편지', text: '첫 줄\n둘째 줄' },
  ]
})

/** the chapter with the cursor at the end of its text */
function open(markdown: string): Editor {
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
  editor.commands.setContent(markdown, { contentType: 'markdown' })
  editor.registerPlugin(writingKeysPlugin(editor), (p, others) => [p, ...others])
  editor.registerPlugin(tabKeyPlugin())
  let end = 0
  editor.state.doc.descendants((n, pos) => {
    if (n.isText) end = pos + n.nodeSize
  })
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, end)))
  return editor
}
const tab = (editor: Editor) =>
  editor.view.dom.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }),
  )
/** what ProseMirror does with one typed character */
function type(editor: Editor, text: string): void {
  const { from, to } = editor.state.selection
  const insert = () => editor.state.tr.insertText(text, from, to)
  if (!editor.view.someProp('handleTextInput', (f) => f(editor.view, from, to, text, insert)))
    editor.view.dispatch(insert())
}

describe('snippets', () => {
  it('leave Tab alone until they are turned on', () => {
    const editor = open('그때 ;주\n')
    tab(editor)
    expect(editor.state.doc.textContent).toBe('그때 ;주\t')
  })

  it('turn the word before the cursor into its text, "<" included', () => {
    saveWritingPrefs(DEFAULT_QUICK_CORRECT, true)
    const editor = open('그때 ;주\n')
    tab(editor)
    expect(editor.state.doc.textContent).toBe('그때 주인공 <김하늘>')
    type(editor, '이')
    expect(editor.state.doc.textContent).toBe('그때 주인공 <김하늘>이')
  })

  it('make a paragraph of each line', () => {
    saveWritingPrefs(DEFAULT_QUICK_CORRECT, true)
    const editor = open(';편지\n')
    tab(editor)
    expect(editor.getMarkdown().trim()).toBe('첫 줄\n\n둘째 줄')
  })

  it('come before the list, which keeps every other Tab', () => {
    saveWritingPrefs(DEFAULT_QUICK_CORRECT, true)
    const editor = open('- 하나\n- ;주\n')
    tab(editor)
    expect(editor.getMarkdown()).toMatch(/^- 하나\n- 주인공/)
    tab(editor)
    expect(editor.getMarkdown()).toMatch(/^- 하나\n\s+- 주인공/)
  })
})

describe('autocorrect', () => {
  it('corrects the word a space ends, and undo takes back only that', () => {
    const editor = open('오늘 \n')
    for (const ch of '됬다 ') type(editor, ch)
    expect(editor.state.doc.textContent).toBe('오늘 됐다 ')
    type(editor, '끝')
    expect(editor.state.doc.textContent).toBe('오늘 됐다 끝')
  })

  it('undo right after it brings the typed word back', () => {
    const editor = open('오늘\n')
    for (const ch of ' 됬다 ') type(editor, ch)
    editor.commands.undo()
    expect(editor.state.doc.textContent).toBe('오늘 됬다 ')
  })

  it('keeps bold, and leaves code alone', () => {
    const bold = open('**됬다**\n')
    type(bold, ' ')
    expect(bold.getMarkdown()).toContain('**됐다')
    const code = open('`됬다`\n')
    type(code, ' ')
    expect(code.state.doc.textContent).toBe('됬다 ')
    const block = open('```\n됬다\n```\n')
    type(block, ' ')
    expect(block.state.doc.textContent).toBe('됬다 ')
  })

  it('does nothing when turned off', () => {
    saveWritingPrefs({ ...DEFAULT_QUICK_CORRECT, on: false }, false)
    const editor = open('됬다\n')
    type(editor, ' ')
    expect(editor.state.doc.textContent).toBe('됬다 ')
  })
})
