// wordpad2 fork: Korean spelling underlines in a manuscript chapter, ported from wordpad
// src/editor/spellcheck.ts. The words are looked up in the browser engine's own Korean dictionary;
// its own underline cannot take a name with particles behind it, so the underline is drawn here.
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { hangulWords, isMyWord } from '@wordpad2/manuscript'
import { TRACK_DELETE } from './changeTags'

export interface Speller {
  /** one answer per word; all false while the dictionary is not there */
  misspelled(words: string[]): boolean[]
  suggestions(word: string): string[]
}
export interface SpellError {
  word: string
  from: number
  to: number
}

const MY_WORDS_KEY = 'wordpad2.myWords'
const DELAY_MS = 400
const DICTIONARY_RETRY_MS = 3000

export function myWords(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(MY_WORDS_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((w): w is string => typeof w === 'string') : []
  } catch {
    return []
  }
}
export const saveMyWords = (words: readonly string[]): void =>
  localStorage.setItem(MY_WORDS_KEY, JSON.stringify([...new Set(words)]))

/** words to leave alone until the app closes */
const ignored = new Set<string>()
export const ignoreWord = (word: string): void => void ignored.add(word)

/** the dictionary comes from the network at first use: a word wrong in every dictionary tells */
export const dictionaryReady = (speller: Speller): boolean =>
  speller.misspelled(['몇일'])[0] === true

/** a chapter's words; code and tracked deletions are left out, and a word split by a change of style is one word */
function wordsIn(doc: PMNode): SpellError[] {
  const out: SpellError[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    if (node.type.spec.code) return false
    let text = ''
    // one character per position, so an offset in `text` is an offset in the paragraph
    node.forEach((child) => {
      const plain =
        child.isText && !child.marks.some((m) => ['code', TRACK_DELETE].includes(m.type.name))
      text += plain ? child.text : ' '.repeat(child.nodeSize)
    })
    for (const w of hangulWords(text))
      out.push({ word: w.word, from: pos + 1 + w.from, to: pos + 1 + w.to })
    return false
  })
  return out
}

const key = new PluginKey<DecorationSet>('wordpad2Spelling')
const live = new Set<() => void>()

/** draw again: a word was added, ignored or taken out */
export const refreshSpelling = (): void => live.forEach((check) => check())

export function spellErrorAt(state: EditorState, pos: number): SpellError | null {
  const hit = key.getState(state)?.find(pos, pos)[0]
  return hit ? { word: state.doc.textBetween(hit.from, hit.to), from: hit.from, to: hit.to } : null
}

export { key as spellingPluginKey }

// shortcut: every pause goes through the whole chapter (each word is looked up once);
// go back to the changed paragraphs only if a very long chapter stutters
export function spellingPlugin(speller: Speller): Plugin<DecorationSet> {
  const known = new Map<string, boolean>()
  const check = (view: EditorView): boolean => {
    if (!dictionaryReady(speller)) return false
    const words = wordsIn(view.state.doc)
    const ask = [...new Set(words.map((w) => w.word))].filter((w) => !known.has(w))
    if (ask.length) speller.misspelled(ask).forEach((bad, i) => known.set(ask[i]!, bad))
    const mine = myWords()
    const wrong = words.filter(
      (w) => known.get(w.word) && !ignored.has(w.word) && !isMyWord(w.word, mine),
    )
    const deco = wrong.map((w) => Decoration.inline(w.from, w.to, { class: 'wp-spell' }))
    view.dispatch(view.state.tr.setMeta(key, DecorationSet.create(view.state.doc, deco)))
    return true
  }
  return new Plugin<DecorationSet>({
    key,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, old) =>
        (tr.getMeta(key) as DecorationSet | undefined) ?? old.map(tr.mapping, tr.doc),
    },
    props: { decorations: (state) => key.getState(state) },
    view: (view) => {
      let timer = 0
      const later = (ms = DELAY_MS) => {
        window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          // redrawing would break the syllable being composed
          if (view.composing) later()
          else if (!check(view)) later(DICTIONARY_RETRY_MS)
        }, ms)
      }
      const now = () => later(0)
      live.add(now)
      later()
      return {
        update: (_view, prev) => {
          if (view.state.doc !== prev.doc) later()
        },
        destroy: () => {
          live.delete(now)
          window.clearTimeout(timer)
        },
      }
    },
  })
}
