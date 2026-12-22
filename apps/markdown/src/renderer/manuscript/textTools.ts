// wordpad2 fork: WordPerfect's Case Toggle, Sort, QuickFormat and Reveal Codes for a manuscript chapter,
// ported from wordpad src/editor/wpTools.ts and revealCodes.ts (what they do: wordpad MECHANICS.md)
import { Fragment, type Mark, type Node as PMNode } from '@tiptap/pm/model'
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import {
  convertCase,
  nextToggle,
  sortOrder,
  type CaseMode,
  type SortMode,
} from '@wordpad2/manuscript'
import { TRACK_DELETE, TRACK_INSERT } from './changeTags'
import { SKIP } from './trackChanges'

/** the selection, or the word the cursor is in */
function caseRange({ selection: { $from, from, to, empty } }: EditorState) {
  if (!empty || !$from.parent.isTextblock) return { from, to }
  const text = $from.parent.textBetween(0, $from.parent.content.size, undefined, '\ufffc')
  const before = /[\p{L}\d']*$/u.exec(text.slice(0, $from.parentOffset))![0].length
  const after = /^[\p{L}\d']*/u.exec(text.slice($from.parentOffset))![0].length
  return { from: from - before, to: to + after }
}

export function changeCase(state: EditorState, mode: CaseMode): Transaction | null {
  const { from, to } = caseRange(state)
  const pieces: { from: number; to: number; text: string; marks: readonly Mark[] }[] = []
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText || node.marks.some((m) => m.type.name === TRACK_DELETE)) return
    const [a, b] = [Math.max(from, pos), Math.min(to, pos + node.nodeSize)]
    if (b > a)
      pieces.push({ from: a, to: b, text: node.text!.slice(a - pos, b - pos), marks: node.marks })
  })
  const target = mode === 'toggle' ? nextToggle(pieces.map((p) => p.text).join('')) : mode
  const tr = state.tr
  for (const p of pieces) {
    // a word can go on from the piece before (a bold first letter)
    const before = state.doc.textBetween(Math.max(0, p.from - 1), p.from, '\n', '\n')
    const text = convertCase(p.text, target, !/[\p{L}\d']/u.test(before))
    if (text !== p.text)
      tr.replaceWith(tr.mapping.map(p.from), tr.mapping.map(p.to), state.schema.text(text, p.marks))
  }
  if (!tr.docChanged) return null
  // the selection stays, so the toggle can go on (a few letters change their length: ß)
  const { anchor, head } = state.selection
  return tr.doc.content.size === state.doc.content.size
    ? tr.setSelection(TextSelection.create(tr.doc, anchor, head))
    : tr
}

/** the blocks a sort puts in order: those selected, or the items of the list around the cursor */
function sortRange({ selection: { $from, $to, empty } }: EditorState) {
  const isList = (n: PMNode) => /^(bullet|ordered|task)List$/.test(n.type.name)
  if (empty) {
    for (let d = $from.depth; d > 0; d--) {
      const list = $from.node(d)
      if (isList(list))
        return { parent: list, start: $from.start(d), first: 0, end: list.childCount }
    }
    return null
  }
  const range = $from.blockRange($to)
  if (!range) return null
  const only = range.parent.child(range.startIndex)
  // one whole list
  if (range.endIndex - range.startIndex === 1 && isList(only))
    return { parent: only, start: range.start + 1, first: 0, end: only.childCount }
  return { parent: range.parent, start: range.start, first: range.startIndex, end: range.endIndex }
}

export function sortBlocks(state: EditorState, mode: SortMode): Transaction | null {
  const range = sortRange(state)
  if (!range) return null
  const nodes: PMNode[] = []
  for (let i = range.first; i < range.end; i++) nodes.push(range.parent.child(i))
  const order = sortOrder(
    nodes.map((n) => n.textContent),
    mode,
  )
  if (order.every((v, i) => v === i)) return null
  const sorted = Fragment.fromArray(order.map((i) => nodes[i]!))
  // a new order is no edit of the words: nothing for change tracking
  return state.tr.replaceWith(range.start, range.start + sorted.size, sorted).setMeta(SKIP, true)
}

/** the looks a chapter's Markdown can hold (a link, a comment or a tracked change is not a look) */
const LOOKS = ['bold', 'italic', 'underline', 'strike', 'highlight', 'code']

export function copyLook(state: EditorState): Mark[] {
  const { $from, from, empty } = state.selection
  const at = empty ? null : state.doc.nodeAt(from)
  const marks = at?.isText ? at.marks : (state.storedMarks ?? $from.marks())
  return marks.filter((m) => LOOKS.includes(m.type.name))
}

export function applyLook(state: EditorState, look: readonly Mark[]): Transaction | null {
  const { from, to, empty } = state.selection
  if (empty) return null
  const tr = state.tr
  for (const name of LOOKS) {
    const type = state.schema.marks[name]
    if (type) tr.removeMark(from, to, type)
  }
  // a look copied in another chapter belongs to that chapter's schema
  for (const m of look) tr.addMark(from, to, state.schema.marks[m.type.name]!.create(m.attrs))
  return tr.docChanged ? tr : null
}

type Span = { mark: string; detail: string; from: number; to: number }
export type Code =
  | { kind: 'text'; text: string; pos: number }
  | { kind: 'cursor' }
  | ({ kind: 'open' | 'close' } & Span)
  /** one thing in the text: a picture, a note, a line break */
  | { kind: 'atom'; name: string; pos: number }
  /** what the paragraph is or sits in; only a heading can be taken off here */
  | { kind: 'block'; name: string; detail: string }

/** the cursor's paragraph as its text and codes */
export function revealCodes(state: EditorState): Code[] {
  const { $head } = state.selection
  const block = $head.parent
  if (!block.isTextblock) return []
  const out: Code[] = []
  for (let d = 1; d < $head.depth; d++) {
    const name = $head.node(d).type.name
    if (/List$|^blockquote$|^table(Cell|Header)$|^footnoteDefinition$/.test(name))
      out.push({ kind: 'block', name, detail: '' })
  }
  if (block.type.name === 'heading')
    out.push({ kind: 'block', name: 'heading', detail: String(block.attrs.level) })

  const start = $head.start()
  let open: { mark: Mark; span: Span }[] = []
  let cursor: number | null = $head.pos
  const putCursor = () => {
    out.push({ kind: 'cursor' })
    cursor = null
  }
  const closeTo = (marks: readonly Mark[], pos: number) => {
    // an ended look also closes those inside it, so the codes never cross
    const from = open.findIndex((o) => !o.mark.isInSet(marks))
    if (from < 0) return
    for (const { span } of open.splice(from).reverse()) {
      span.to = pos
      out.push({ ...span, kind: 'close' })
    }
  }
  block.forEach((child, offset) => {
    const pos = start + offset
    closeTo(child.marks, pos)
    for (const mark of child.marks) {
      if (open.some((o) => o.mark.eq(mark))) continue
      const detail = mark.type.name === 'link' ? String(mark.attrs.href ?? '') : ''
      const code = { kind: 'open' as const, mark: mark.type.name, detail, from: pos, to: pos }
      out.push(code)
      open.push({ mark, span: code })
    }
    if (!child.isText) {
      if (cursor === pos) putCursor()
      out.push({ kind: 'atom', name: child.type.name, pos })
      return
    }
    const text = child.text!
    const at = cursor === null ? -1 : cursor - pos
    if (at < 0 || at > text.length) return void out.push({ kind: 'text', text, pos })
    if (at > 0) out.push({ kind: 'text', text: text.slice(0, at), pos })
    putCursor()
    if (at < text.length) out.push({ kind: 'text', text: text.slice(at), pos: pos + at })
  })
  closeTo([], start + block.content.size)
  open = []
  if (cursor !== null) putCursor()
  return out
}

/** deleting a code takes its look off, as in WordPerfect */
export function removeCode(state: EditorState, code: Code): Transaction | null {
  if (code.kind === 'open' || code.kind === 'close')
    return state.tr.removeMark(code.from, code.to, state.schema.marks[code.mark])
  if (code.kind === 'block' && code.name === 'heading')
    return state.tr.setNodeMarkup(state.selection.$head.before(), state.schema.nodes.paragraph, {})
  return null
}

/** tracked changes are settled in their own bar */
export const canRemove = (code: Code): boolean =>
  code.kind === 'block'
    ? code.name === 'heading'
    : (code.kind === 'open' || code.kind === 'close') &&
      code.mark !== TRACK_INSERT &&
      code.mark !== TRACK_DELETE
