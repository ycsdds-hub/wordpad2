// wordpad2 fork: tracked changes in a manuscript chapter (Word's Review > Track Changes), ported from
// wordpad src/editor/trackChanges.ts. Added text is marked, deleted text stays and is marked.
// Only text and pictures put in or taken out are tracked: not styles, paragraph breaks or sizes.
import { getText, Mark, type Editor } from '@tiptap/core'
import {
  Fragment,
  Slice,
  type Mark as PMMark,
  type MarkType,
  type Node as PMNode,
  type NodeType,
} from '@tiptap/pm/model'
import {
  Plugin,
  PluginKey,
  TextSelection,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state'
import { Mapping, ReplaceStep, type StepMap } from '@tiptap/pm/transform'
import { TRACK_DELETE, TRACK_INSERT } from './changeTags'

const TRACKING_KEY = 'wordpad2.trackChanges'
export const trackingPref = (): boolean => localStorage.getItem(TRACKING_KEY) === '1'
export const saveTrackingPref = (on: boolean): void =>
  localStorage.setItem(TRACKING_KEY, on ? '1' : '0')

const changeMark = (name: string, tag: 'ins' | 'del') =>
  Mark.create({
    name,
    inclusive: false,
    excludes: `${TRACK_INSERT} ${TRACK_DELETE}`,
    // before the strikethrough, which also takes a <del>
    parseHTML: () => [{ tag: `${tag}[data-track]`, priority: 60 }],
    renderHTML: () => [tag, { 'data-track': '', class: `wp-track-${tag}` }, 0],
    // saved by serializeWithTags
    parseMarkdown: (token, h) =>
      h.applyMark(
        name,
        h
          .parseInline(token.tokens ?? [])
          // applyMark marks text only
          .map((n) =>
            n.type === 'image' ? { ...n, marks: [...(n.marks ?? []), { type: name }] } : n,
          ),
      ),
  })
/** in every document's schema (it is fixed at start); only a chapter ever gets the marks */
export const TrackMarks = [changeMark(TRACK_INSERT, 'ins'), changeMark(TRACK_DELETE, 'del')]

export interface ChangeRange {
  kind: 'insert' | 'delete'
  from: number
  to: number
}

/** the document's changes; neighbours of the same kind are one */
export function changeRanges(doc: PMNode): ChangeRange[] {
  const out: ChangeRange[] = []
  doc.descendants((node, pos) => {
    if (!node.isInline) return true
    const name = node.marks.find((m) => [TRACK_INSERT, TRACK_DELETE].includes(m.type.name))?.type
      .name
    if (!name) return false
    const kind = name === TRACK_INSERT ? 'insert' : 'delete'
    const last = out[out.length - 1]
    if (last?.kind === kind && last.to === pos) last.to = pos + node.nodeSize
    else out.push({ kind, from: pos, to: pos + node.nodeSize })
    return false
  })
  return out
}

/** transactions of this file are not tracked again */
/** a transaction that carries this is no change to track */
export const SKIP = 'wordpad2TrackSkip'

/** what the file can keep a mark on; other inline nodes (a line break, a footnote) really go */
const KEPT = new Set(['text', 'image'])

/** the deleted piece with the mark on, without text that was only added while tracking */
function markDeleted(content: Fragment, parent: NodeType, ins: MarkType, del: PMMark): Fragment {
  const kids: PMNode[] = []
  content.forEach((node) => {
    if (!node.isInline) {
      // a page break or a rule cannot take a mark: it really goes
      if (!node.isLeaf) kids.push(node.copy(markDeleted(node.content, node.type, ins, del)))
      return
    }
    if (ins.isInSet(node.marks) || !KEPT.has(node.type.name)) return
    const marks = del.addToSet(node.marks)
    // code takes no other mark: it really goes, or it could never be deleted
    if (parent.allowsMarkType(del.type) && del.isInSet(marks)) kids.push(node.mark(marks))
  })
  return Fragment.fromArray(kids)
}

/** put a deleted piece back at `pos` with the mark on; how much the document grew */
function reinsertDeleted(tr: Transaction, pos: number, slice: Slice): number {
  const { trackInsert, trackDelete } = tr.doc.type.schema.marks
  const parent = tr.doc.resolve(pos).parent.type
  const content = markDeleted(slice.content, parent, trackInsert!, trackDelete!.create())
  let any = false
  content.descendants((node) => {
    any ||= node.isInline
    return !any
  })
  if (!any) return 0
  const before = tr.doc.content.size
  tr.replace(pos, pos, new Slice(content, slice.openStart, slice.openEnd))
  return tr.doc.content.size - before
}

/**
 * What an open Korean syllable changed. Its letters are rewritten at every key and a mark would break
 * it, so the marks are put on when it is done. Positions are kept in the current document.
 */
interface Composing {
  ins: { from: number; to: number }[]
  del: { pos: number; slice: Slice }[]
}

function finishComposing(state: EditorState, c: Composing): Transaction | null {
  const tr = state.tr.setMeta(SKIP, true)
  const clamp = (n: number) => Math.max(0, Math.min(n, tr.doc.content.size))
  for (const d of [...c.del].sort((a, b) => b.pos - a.pos))
    reinsertDeleted(tr, clamp(d.pos), d.slice)
  for (const r of c.ins) {
    const from = clamp(tr.mapping.map(r.from, 1))
    const to = clamp(tr.mapping.map(r.to, -1))
    if (to > from) tr.addMark(from, to, state.schema.marks[TRACK_INSERT]!.create())
  }
  c.ins = []
  c.del = []
  return tr.steps.length ? tr : null
}

/** a picture resized or redrawn in place is replaced by itself with other attributes */
function samePicture(before: PMNode, step: ReplaceStep): boolean {
  const old = before.nodeAt(step.from)
  const next = step.slice.content.firstChild
  return (
    old?.type.name === 'image' &&
    next?.type === old.type &&
    step.slice.content.childCount === 1 &&
    step.to - step.from === old.nodeSize
  )
}

/** mark what the user's transactions added, and put back what they deleted */
function track(
  trs: readonly Transaction[],
  oldState: EditorState,
  newState: EditorState,
  comp: Composing,
): Transaction | null {
  const maps: StepMap[] = []
  const inserted: { at: number; from: number; to: number }[] = []
  const deleted: { at: number; pos: number; slice: Slice; cursor?: 'before' | 'after' }[] = []
  let selection = oldState.selection
  for (const t of trs) {
    const skip = t.getMeta(SKIP) || t.getMeta('history$') || t.getMeta('addToHistory') === false
    const composing = t.getMeta('composition') !== undefined
    t.steps.forEach((step, i) => {
      const before = t.docs[i]!
      const map = step.getMap()
      const tracked = !skip && step instanceof ReplaceStep && !samePicture(before, step)
      if (tracked) {
        const { from, to, slice } = step
        if (composing) {
          // rewriting the open syllable deletes nothing; replacing a selection does
          if (to > from && !comp.ins.some((r) => r.from < to && r.to > from))
            comp.del.push({ pos: from, slice: before.slice(from, to) })
        } else {
          if (to > from) {
            // Backspace leaves the caret before the deleted text, Delete after it
            const cursor = slice.size
              ? undefined
              : selection.empty && selection.from === to
                ? 'before'
                : 'after'
            deleted.push({ at: maps.length, pos: from, slice: before.slice(from, to), cursor })
          }
          if (slice.size) inserted.push({ at: maps.length, from, to: from + slice.size })
        }
      }
      comp.ins = comp.ins.map((r) => ({ from: map.map(r.from, -1), to: map.map(r.to, 1) }))
      comp.del = comp.del.map((d) => ({ ...d, pos: map.map(d.pos, -1) }))
      if (tracked && composing && step.slice.size)
        comp.ins.push({ from: step.from, to: step.from + step.slice.size })
      maps.push(map)
    })
    selection = t.selection
  }
  if (!inserted.length && !deleted.length) return null

  const { trackInsert, trackDelete } = newState.schema.marks
  const now = (at: number, pos: number, assoc: number) =>
    new Mapping(maps.slice(at + 1)).map(pos, assoc)
  const tr = newState.tr.setMeta(SKIP, true)
  for (const r of inserted) {
    const from = now(r.at, r.from, -1)
    const to = now(r.at, r.to, 1)
    if (to > from) tr.removeMark(from, to, trackDelete!).addMark(from, to, trackInsert!.create())
  }
  let caret: number | null = null
  for (const d of deleted.reverse()) {
    const pos = tr.mapping.map(now(d.at, d.pos, -1), -1)
    const added = reinsertDeleted(tr, pos, d.slice)
    if (added && d.cursor) caret ??= d.cursor === 'before' ? pos : pos + added
  }
  if (caret !== null && newState.selection.empty)
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(caret, tr.doc.content.size))))
  return tr.steps.length ? tr : null
}

export const trackChangesKey = new PluginKey('wordpad2TrackChanges')

/** registered while a chapter is open and tracking is on */
export function trackChangesPlugin(): Plugin {
  const comp: Composing = { ins: [], del: [] }
  return new Plugin({
    key: trackChangesKey,
    appendTransaction: (trs, oldState, newState) => track(trs, oldState, newState, comp),
    props: {
      handleDOMEvents: {
        compositionend: (view) => {
          // after the transaction that ends it
          setTimeout(() => {
            if (view.isDestroyed || view.composing) return
            const tr = finishComposing(view.state, comp)
            if (tr) view.dispatch(tr)
          }, 0)
          return false
        },
      },
    },
  })
}

function resolve(state: EditorState, ranges: ChangeRange[], accept: boolean): Transaction {
  const tr = state.tr.setMeta(SKIP, true)
  // from the end, so the places before stay right
  for (const r of [...ranges].reverse()) {
    if ((r.kind === 'insert') !== accept) {
      tr.delete(r.from, r.to)
      // a paragraph it empties goes too, where the block around it can do without
      const $at = tr.doc.resolve(r.from)
      const index = $at.index(-1)
      if (!$at.parent.content.size && $at.node(-1).canReplace(index, index + 1))
        tr.delete($at.before(), $at.after())
    } else
      tr.removeMark(
        r.from,
        r.to,
        state.schema.marks[r.kind === 'insert' ? TRACK_INSERT : TRACK_DELETE]!,
      )
  }
  return tr
}

export function resolveAll(editor: Editor, accept: boolean): void {
  editor.view.dispatch(resolve(editor.state, changeRanges(editor.state.doc), accept))
}

/** select the next (1) or previous (-1) change, going round at the end */
export function goToChange(editor: Editor, step: 1 | -1): void {
  const { doc, selection, tr } = editor.state
  const all = changeRanges(doc)
  const next =
    step === 1
      ? (all.find((c) => c.from >= selection.to) ?? all[0])
      : (all.findLast((c) => c.to <= selection.from) ?? all[all.length - 1])
  if (next)
    editor.view.dispatch(
      tr.setSelection(TextSelection.create(doc, next.from, next.to)).scrollIntoView(),
    )
}

/** settle the changes the selection touches, then go on; with none there, only go to the next */
export function resolveHere(editor: Editor, accept: boolean): void {
  const { from, to, empty } = editor.state.selection
  const here = changeRanges(editor.state.doc).filter((c) =>
    empty ? c.from <= from && from <= c.to : c.from < to && c.to > from,
  )
  if (here.length) editor.view.dispatch(resolve(editor.state, here, accept))
  goToChange(editor, 1)
}

/** the document as it reads with every change accepted: for exports, printing and counting */
export function acceptedDoc(state: EditorState): PMNode {
  const ranges = changeRanges(state.doc)
  return ranges.length ? resolve(state, ranges, true).doc : state.doc
}
export const acceptedText = (editor: Editor): string =>
  getText(acceptedDoc(editor.state), { blockSeparator: '\n\n' })
