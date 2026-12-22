// wordpad2 fork: snippets (word + Tab) and autocorrect while typing in a manuscript chapter,
// ported from wordpad src/editor/snippets.ts and wpTools.ts
import type { Editor, JSONContent } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import {
  findSnippet,
  parseQuickCorrect,
  quickCorrect,
  type QuickCorrectPrefs,
  type Snippet,
} from '@wordpad2/manuscript'

const QUICK_CORRECT_KEY = 'wordpad2.quickCorrect'
const TAB_SNIPPETS_KEY = 'wordpad2.tabSnippets'

// this PC's taste, read when a key needs it: every open tab follows a change at once
export const quickCorrectPrefs = (): QuickCorrectPrefs =>
  parseQuickCorrect(localStorage.getItem(QUICK_CORRECT_KEY))
/** off at first: Tab is a tab until the writer asks for snippets */
export const tabSnippets = (): boolean => localStorage.getItem(TAB_SNIPPETS_KEY) === '1'

export function saveWritingPrefs(prefs: QuickCorrectPrefs, tab: boolean): void {
  localStorage.setItem(QUICK_CORRECT_KEY, JSON.stringify(prefs))
  localStorage.setItem(TAB_SNIPPETS_KEY, tab ? '1' : '0')
}

/** the open manuscript's snippets (the pane fills it from tools.json) */
export const snippetSource: { current: readonly Snippet[] } = { current: [] }

/** the paragraph up to the cursor; a picture or a line break counts as one character */
const textBefore = ({ state }: EditorView): string => {
  const { $from } = state.selection
  return $from.parent.textBetween(0, $from.parentOffset, undefined, (leaf) =>
    leaf.type.name === 'hardBreak' ? '\n' : '\ufffc',
  )
}

/** true when the word before the cursor was a trigger and is now its text */
export function expandSnippet(editor: Editor, snippets: readonly Snippet[]): boolean {
  const { $from, empty } = editor.state.selection
  if (!empty || !$from.parent.isTextblock) return false
  const hit = findSnippet(textBefore(editor.view), snippets)
  if (!hit) return false
  // text nodes, not a string: a string is read as HTML and loses its "<"
  const text = (t: string): JSONContent[] => (t ? [{ type: 'text', text: t }] : [])
  const lines = hit.snippet.text.split('\n')
  const content =
    lines.length === 1
      ? text(lines[0]!)
      : lines.map((line) => ({ type: 'paragraph', content: text(line) }))
  return editor.commands.insertContentAt({ from: $from.pos - hit.length, to: $from.pos }, content)
}

/** type `text`, then correct the word it ended, as a step of its own: Ctrl+Z takes back only that */
function correct(view: EditorView, from: number, to: number, text: string): boolean {
  if (from !== to || text.length !== 1) return false
  const $from = view.state.doc.resolve(from)
  if ($from.parent.type.spec.code || $from.marks().some((m) => m.type.name === 'code')) return false
  const change = quickCorrect(textBefore(view), text, quickCorrectPrefs())
  if (!change) return false
  if (change.from === change.to) return true
  view.dispatch(view.state.tr.insertText(text, from))
  const start = $from.start()
  const { tr } = view.state
  view.dispatch(closeHistory(tr.insertText(change.text, start + change.from, start + change.to)))
  return true
}

export const writingKeysPluginKey = new PluginKey('wordpad2WritingKeys')

/** goes before the editor's own keys: a list would take the Tab for itself */
export const writingKeysPlugin = (editor: Editor): Plugin =>
  new Plugin({
    key: writingKeysPluginKey,
    props: {
      handleKeyDown: (_view, event) =>
        event.key === 'Tab' &&
        !(event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) &&
        editor.isEditable &&
        tabSnippets() &&
        expandSnippet(editor, snippetSource.current),
      handleTextInput: (view, from, to, text) => !view.composing && correct(view, from, to, text),
    },
  })
