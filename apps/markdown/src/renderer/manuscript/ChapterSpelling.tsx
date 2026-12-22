// wordpad2 fork: spelling underlines in the open chapter, and the menu on an underlined word
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { Editor } from '@tiptap/core'
import {
  ignoreWord,
  myWords,
  refreshSpelling,
  saveMyWords,
  spellErrorAt,
  spellingPlugin,
  spellingPluginKey,
  type SpellError,
  type Speller,
} from './spelling'
import { useManuscriptText } from './strings'

const MAX_SUGGESTIONS = 6

export function ChapterSpelling({
  editor,
  speller,
  enabled,
}: {
  editor: Editor | null
  speller: Speller | undefined
  enabled: boolean
}) {
  const tx = useManuscriptText()
  const box = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<
    (SpellError & { x: number; y: number; suggestions: string[] }) | null
  >(null)

  useEffect(() => {
    if (!editor || !speller || !enabled) return
    editor.registerPlugin(spellingPlugin(speller))
    const dom = editor.view.dom
    const onContextMenu = (e: MouseEvent) => {
      // with a selection the editor's own menu is meant
      if (!editor.state.selection.empty) return
      const pos = editor.view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos
      const hit = pos === undefined ? null : spellErrorAt(editor.state, pos)
      if (!hit) return
      e.preventDefault()
      const suggestions = speller.suggestions(hit.word).slice(0, MAX_SUGGESTIONS)
      setMenu({ ...hit, x: e.clientX, y: e.clientY, suggestions })
    }
    dom.addEventListener('contextmenu', onContextMenu)
    return () => {
      dom.removeEventListener('contextmenu', onContextMenu)
      setMenu(null)
      if (!editor.isDestroyed) editor.unregisterPlugin(spellingPluginKey)
    }
  }, [editor, speller, enabled])

  useEffect(() => {
    const el = box.current
    if (!menu || !el) return
    // keep it inside the window
    const r = el.getBoundingClientRect()
    el.style.left = `${Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 4))}px`
    el.style.top = `${Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 4))}px`
    el.querySelector('button')?.focus()
    const outside = (e: Event) => {
      if (!el.contains(e.target as Node)) setMenu(null)
    }
    window.addEventListener('mousedown', outside, true)
    window.addEventListener('wheel', outside, true)
    return () => {
      window.removeEventListener('mousedown', outside, true)
      window.removeEventListener('wheel', outside, true)
    }
  }, [menu])

  if (!menu || !editor) return null
  const close = () => {
    setMenu(null)
    editor.view.focus()
  }
  const replace = (text: string) => {
    const { state } = editor
    if (state.doc.textBetween(menu.from, menu.to) === menu.word)
      editor.view.dispatch(state.tr.insertText(text, menu.from, menu.to))
    close()
  }
  const accept = (how: 'add' | 'ignore') => {
    if (how === 'add') saveMyWords([...myWords(), menu.word])
    else ignoreWord(menu.word)
    refreshSpelling()
    close()
  }
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      close()
    } else if (step) {
      e.preventDefault()
      const items = [...box.current!.querySelectorAll('button')]
      const at = items.indexOf(document.activeElement as HTMLButtonElement)
      items[(at + step + items.length) % items.length]?.focus()
    }
  }
  const item = (label: string, run: () => void, className = '') => (
    <button
      key={label + className}
      type="button"
      role="menuitem"
      className={`wp-spell-item ${className}`}
      onClick={run}
    >
      {label}
    </button>
  )
  return (
    <div
      ref={box}
      className="wp-spell-menu"
      role="menu"
      aria-label={tx('manuscriptSpelling')}
      style={{ left: menu.x, top: menu.y }}
      onKeyDown={onKey}
    >
      {menu.suggestions.length ? (
        menu.suggestions.map((s) => item(s, () => replace(s), 'suggestion'))
      ) : (
        <div className="wp-spell-none">{tx('manuscriptNoSuggestion')}</div>
      )}
      <div className="wp-spell-sep" role="separator" />
      {item(tx('manuscriptAddMyWord'), () => accept('add'))}
      {item(tx('manuscriptIgnoreWord'), () => accept('ignore'))}
    </div>
  )
}
