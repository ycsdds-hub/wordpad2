// wordpad2 fork: Tab in a manuscript chapter, ported from wordpad src/editor/snippets.ts (TabKey)
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state'

export const tabKeyPluginKey = new PluginKey('wordpad2TabKey')

/**
 * What lists (indent), tables (next cell) and menus leave of Tab: a tab character in a paragraph or
 * code, and never the browser's own move out of the text. Registered last, after their keys.
 */
export const tabKeyPlugin = (): Plugin =>
  new Plugin({
    key: tabKeyPluginKey,
    props: {
      handleKeyDown(view, event) {
        if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return false
        if (!view.editable) return false
        const { selection, tr } = view.state
        const parent = selection.$from.parent.type
        // a selected picture stays: only text takes a tab (a heading's would be lost when read back)
        if (
          !event.shiftKey &&
          selection instanceof TextSelection &&
          (parent.name === 'paragraph' || parent.spec.code)
        ) {
          view.dispatch(tr.insertText('\t').scrollIntoView())
        }
        return true
      },
    },
  })
