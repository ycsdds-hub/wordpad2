// wordpad2 fork: spelling underlines in a manuscript chapter
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Editor } from '@tiptap/core'
import { undoDepth } from '@tiptap/pm/history'
import { buildExtensions } from '../src/renderer/editor/extensions'
import {
  ignoreWord,
  refreshSpelling,
  saveMyWords,
  spellErrorAt,
  spellingPlugin,
} from '../src/renderer/manuscript/spelling'

const WRONG = ['몇일', '김하늘은', '금새', '역활']
let ready = true
const speller = {
  misspelled: vi.fn((words: string[]) => words.map((w) => ready && WRONG.includes(w))),
  suggestions: () => [],
}
const editors: Editor[] = []
beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  ready = true
})
afterEach(() => vi.useRealTimers())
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
  editor.registerPlugin(spellingPlugin(speller))
  return editor
}
const marked = (editor: Editor) =>
  [...editor.view.dom.querySelectorAll('.wp-spell')].map((el) => el.textContent)

it('underlines wrong words after a pause, not in code', () => {
  const editor = open('몇일 뒤 `금새` 왔다.\n\n```\n역활\n```\n')
  expect(marked(editor)).toEqual([])
  vi.advanceTimersByTime(500)
  expect(marked(editor)).toEqual(['몇일'])
  expect(spellErrorAt(editor.state, 2)).toEqual({ word: '몇일', from: 1, to: 3 })
  expect(spellErrorAt(editor.state, 5)).toBeNull()
})

it('follows the text, and takes a word split by bold as one', () => {
  const editor = open('그 역**활**은\n')
  editor.view.dispatch(editor.state.tr.insertText('아 ', 1))
  editor.view.dispatch(
    editor.state.tr.delete(editor.state.doc.content.size - 2, editor.state.doc.content.size - 1),
  )
  vi.advanceTimersByTime(500)
  expect(marked(editor).join('')).toBe('역활')
})

it('does not change the document or its history', () => {
  const editor = open('몇일\n')
  const before = editor.state.doc
  const depth = undoDepth(editor.state)
  vi.advanceTimersByTime(500)
  expect(editor.state.doc).toBe(before)
  expect(undoDepth(editor.state)).toBe(depth)
})

it('leaves added and ignored words alone', () => {
  const editor = open('김하늘은 금새 왔다\n')
  vi.advanceTimersByTime(500)
  expect(marked(editor)).toEqual(['김하늘은', '금새'])
  saveMyWords(['김하늘'])
  ignoreWord('금새')
  refreshSpelling()
  vi.advanceTimersByTime(1)
  expect(marked(editor)).toEqual([])
})

it('waits for the dictionary instead of taking every word for right', () => {
  ready = false
  const editor = open('몇일\n')
  vi.advanceTimersByTime(1000)
  expect(marked(editor)).toEqual([])
  ready = true
  vi.advanceTimersByTime(3500)
  expect(marked(editor)).toEqual(['몇일'])
})
