// wordpad2 fork: Tab in a manuscript chapter, and a leading tab saved so it reads back as text
import { afterAll, describe, expect, it } from 'vitest'
import { Editor, type JSONContent } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { buildExtensions } from '../src/renderer/editor/extensions'
import { tabKeyPlugin } from '../src/renderer/manuscript/tabKey'

const editors: Editor[] = []
afterAll(() => {
  for (const e of editors) e.destroy()
})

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
  editor.registerPlugin(tabKeyPlugin())
  return editor
}
/** Tab at `pos`; whether the editor kept the key from the browser */
function tab(editor: Editor, pos: number, init: KeyboardEventInit = {}): boolean {
  const { state, dom } = editor.view
  editor.view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, pos)))
  const event = new KeyboardEvent('keydown', {
    key: 'Tab',
    bubbles: true,
    cancelable: true,
    ...init,
  })
  dom.dispatchEvent(event)
  return event.defaultPrevented
}

describe('Tab in a chapter', () => {
  it('puts a tab in a paragraph, and Shift+Tab only stays in the text', () => {
    const editor = open('가나\n')
    expect(tab(editor, 2)).toBe(true)
    expect(editor.state.doc.textContent).toBe('가\t나')
    expect(tab(editor, 2, { shiftKey: true })).toBe(true)
    expect(editor.state.doc.textContent).toBe('가\t나')
    expect(tab(editor, 2, { ctrlKey: true })).toBe(false)
  })

  it('still indents a list item', () => {
    const editor = open('- 하나\n- 둘\n')
    let last = 0
    editor.state.doc.descendants((n, pos) => {
      if (n.isText) last = pos
    })
    expect(tab(editor, last)).toBe(true)
    expect(editor.getMarkdown()).toMatch(/^- 하나\n\s+- 둘/)
  })

  it('leaves a selected picture alone', () => {
    const editor = open('![a](assets/a.png)\n')
    const { state, dom } = editor.view
    editor.view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, 1)))
    dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }))
    expect(editor.getMarkdown()).toContain('![a](assets/a.png)')
  })
})

describe('a leading tab in the saved text', () => {
  const text = (t: string, marks?: JSONContent['marks']): JSONContent => ({
    type: 'text',
    text: t,
    marks,
  })
  it.each<[string, JSONContent[]]>([
    ['one', [text('\t첫')]],
    ['two', [text('\t\t첫')]],
    ['only a tab', [text('\t')]],
    ['before bold', [text('\t'), text('굵게', [{ type: 'bold' }])]],
    ['in the middle', [text('가\t나')]],
  ])('%s: comes back as the same paragraph', (_name, content) => {
    const editor = open('')
    editor.commands.setContent({ type: 'doc', content: [{ type: 'paragraph', content }] })
    const again = open(editor.getMarkdown())
    expect(again.state.doc.firstChild!.toJSON()).toEqual(editor.state.doc.firstChild!.toJSON())
  })
})
