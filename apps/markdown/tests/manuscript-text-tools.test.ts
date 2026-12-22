// wordpad2 fork: case, sorting, copying a look and the formatting codes of a chapter
import { afterAll, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { buildExtensions } from '../src/renderer/editor/extensions'
import {
  applyLook,
  changeCase,
  copyLook,
  removeCode,
  revealCodes,
  sortBlocks,
} from '../src/renderer/manuscript/textTools'

const editors: Editor[] = []
afterAll(() => editors.forEach((e) => e.destroy()))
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
  })
  editors.push(editor)
  editor.commands.setContent(markdown, { contentType: 'markdown' })
  return editor
}
/** select from the start of `a` to the end of `b` */
function pick(editor: Editor, a: string, b = a): void {
  let from = -1
  let to = -1
  editor.state.doc.descendants((n, pos) => {
    if (n.isText && from < 0 && n.text!.includes(a)) from = pos + n.text!.indexOf(a)
    if (n.isText && n.text!.includes(b)) to = pos + n.text!.indexOf(b) + b.length
  })
  editor.commands.setTextSelection({ from, to })
}
const run = (editor: Editor, make: (s: EditorState) => Transaction | null) => {
  const tr = make(editor.state)
  if (tr) editor.view.dispatch(tr)
  return editor.getMarkdown().trim()
}

describe('letter case', () => {
  it('keeps the looks, and goes on inside a word cut by one', () => {
    const e = open('say **h**ello 한글 now')
    pick(e, 'say', 'now')
    expect(run(e, (s) => changeCase(s, 'title'))).toBe('Say **H**ello 한글 Now')
    // the selection stays, so the toggle can go on
    expect(run(e, (s) => changeCase(s, 'toggle'))).toBe('say **h**ello 한글 now')
    expect(run(e, (s) => changeCase(s, 'toggle'))).toBe('SAY **H**ELLO 한글 NOW')
  })
  it("takes the cursor's word when nothing is selected", () => {
    const e = open('one two three')
    e.commands.setTextSelection(7)
    expect(run(e, (s) => changeCase(s, 'upper'))).toBe('one TWO three')
    expect(e.state.selection.from).toBe(7)
  })
})

describe('sorting', () => {
  it('sorts selected paragraphs, or the list around the cursor, and nothing else', () => {
    const e = open('머리\n\n다\n\n**가**\n\n나\n\n꼬리')
    pick(e, '다', '나')
    expect(run(e, (s) => sortBlocks(s, 'asc'))).toBe('머리\n\n**가**\n\n나\n\n다\n\n꼬리')
    e.commands.setTextSelection(1)
    expect(sortBlocks(e.state, 'asc')).toBeNull()
    const list = open('글\n\n- 3개\n- 20개\n- 1개')
    pick(list, '20')
    list.commands.setTextSelection(list.state.selection.from)
    expect(run(list, (s) => sortBlocks(s, 'numDesc'))).toBe('글\n\n- 20개\n- 3개\n- 1개')
  })
})

describe('copying a look', () => {
  it('replaces the looks of the target and leaves its link', () => {
    const e = open('***본*** 글\n\n~~여기~~ [고리](https://example.com)')
    pick(e, '본')
    const look = copyLook(e.state)
    pick(e, '여기', '고리')
    const out = run(e, (s) => applyLook(s, look))
    expect(out).not.toContain('~~')
    expect(out).toContain('https://example.com')
    pick(e, '고리')
    expect(
      copyLook(e.state)
        .map((m) => m.type.name)
        .sort(),
    ).toEqual(['bold', 'italic'])
  })
})

describe('formatting codes', () => {
  const shape = (e: Editor) =>
    revealCodes(e.state)
      .map((c) =>
        c.kind === 'text'
          ? c.text
          : c.kind === 'cursor'
            ? '|'
            : c.kind === 'open'
              ? `[${c.mark}>`
              : c.kind === 'close'
                ? `<${c.mark}]`
                : `{${c.name}}`,
      )
      .join('')
  it('lists the paragraph with nested codes and the cursor', () => {
    const e = open('## 앞 **굵 *둘*** 뒤')
    e.commands.setTextSelection(2)
    expect(shape(e)).toBe('{heading}앞| [bold>굵 [italic>둘<italic]<bold] 뒤')
  })
  it('takes a look or a heading off', () => {
    const e = open('## 앞 **굵** 뒤')
    const code = (kind: string) => revealCodes(e.state).find((c) => c.kind === kind)!
    expect(run(e, (s) => removeCode(s, code('close')))).toBe('## 앞 굵 뒤')
    expect(run(e, (s) => removeCode(s, code('block')))).toBe('앞 굵 뒤')
  })
})
