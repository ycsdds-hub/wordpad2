// wordpad2 fork: ported from wordpad src/editor/pasteImages.ts (same author). Where the old app kept
// a picture's width and wrap in node attributes, wordpad2 keeps them in its name `name|width|wrap`.
import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import {
  MIN_IMAGE_WIDTH,
  PASTE_KEY,
  changeImageAlt,
  fitRow,
  formatLayers,
  imageAlt,
  parseImageAlt,
  parseLayers,
  parsePastePrefs,
  type ImageWrap,
  type Layers,
  type PastePrefs,
} from '@wordpad2/manuscript'

/** the gap between pictures side by side (the left and right margin of a with-text picture) */
export const ROW_GAP = 4
/** a pasted picture's name in the chapter (the old wordpad's) */
export const PASTED_NAME = '그림판'

export function pastePrefs(): PastePrefs {
  try {
    return parsePastePrefs(localStorage.getItem(PASTE_KEY))
  } catch {
    return parsePastePrefs(null)
  }
}
export function savePastePrefs(change: Partial<PastePrefs>): void {
  try {
    localStorage.setItem(PASTE_KEY, JSON.stringify({ ...pastePrefs(), ...change }))
  } catch {
    // no storage: the choice lasts only for this paste
  }
}

type Hit = { pos: number; node: PMNode }

const isImage = (n: PMNode | null | undefined): n is PMNode => n?.type.name === 'image'
const wrapOf = (n: PMNode): ImageWrap => parseImageAlt(String(n.attrs.alt ?? '')).wrap
const widthOf = (n: PMNode): number | null => parseImageAlt(String(n.attrs.alt ?? '')).width

function setAlt(tr: Transaction, pos: number, node: PMNode, change: { width?: number | null; wrap?: ImageWrap }) {
  const alt = changeImageAlt(String(node.attrs.alt ?? ''), change)
  if (alt !== node.attrs.alt) tr.setNodeMarkup(pos, undefined, { ...node.attrs, alt })
}

/** a picture that takes its own line goes into the line like a letter (to sit beside another) */
const withText = (tr: Transaction, pos: number, node: PMNode) => {
  if (wrapOf(node) === 'inline') setAlt(tr, pos, node, { wrap: 'with-text' })
}

/** the picture in the chapter with this file (a pasted drawing file is used once, so the file finds it) */
export function findImage(doc: PMNode, src: string): Hit | null {
  let hit: Hit | null = null
  doc.descendants((node, pos) => {
    if (hit) return false
    if (isImage(node) && node.attrs.src === src) hit = { pos, node }
    return !hit
  })
  return hit
}

/** the nearest picture before `pos` */
export function imageBefore(doc: PMNode, pos: number): Hit | null {
  let hit: Hit | null = null
  doc.nodesBetween(0, pos, (node, p) => {
    if (isImage(node) && p < pos) hit = { pos: p, node }
  })
  return hit
}

/**
 * Puts a pasted drawing `file` in the chapter. Beside, with the cursor right after a picture: next
 * to it (both in the line like letters); otherwise in a paragraph of its own. The cursor ends right
 * after it, so the next paste goes beside it.
 */
export function placePasted(editor: Editor, file: string, prefs: PastePrefs, at?: number): boolean {
  const view = editor.view
  if (at !== undefined) {
    const pos = Math.max(0, Math.min(at, view.state.doc.content.size))
    view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos))))
  }
  const { state } = view
  const $from = state.selection.$from
  const before = $from.nodeBefore
  if (prefs.place === 'beside' && isImage(before)) {
    const tr = state.tr
    withText(tr, $from.pos - before.nodeSize, before)
    tr.insert(
      $from.pos,
      state.schema.nodes.image!.create({ src: file, alt: imageAlt(PASTED_NAME, null, 'with-text') }),
    )
    tr.setSelection(TextSelection.create(tr.doc, $from.pos + 1))
    view.dispatch(tr.scrollIntoView())
    return true
  }
  // a paragraph of its own (beside text, the text would sit at the picture's bottom); the paragraph
  // being written splits at the cursor
  const ok = editor
    .chain()
    .focus()
    .insertContent({
      type: 'paragraph',
      content: [{ type: 'image', attrs: { src: file, alt: PASTED_NAME } }],
    })
    .run()
  if (!ok) return false
  const hit = findImage(view.state.doc, file)
  if (hit) {
    view.dispatch(
      view.state.tr.setSelection(TextSelection.create(view.state.doc, hit.pos + hit.node.nodeSize)),
    )
  }
  return true
}

/**
 * The picture at `pos` beside the picture before it: alone in its paragraph, it moves to the end of
 * the paragraph above (empty lines skipped) when that ends with a picture; right after a picture in
 * the same paragraph, it stays. Both go in the line like letters. Null when no picture is before it.
 */
export function besideTr(state: EditorState, pos: number): Transaction | null {
  const node = state.doc.nodeAt(pos)
  if (!isImage(node)) return null
  const tr = state.tr
  const $p = state.doc.resolve(pos)
  const prevSibling = $p.nodeBefore
  if (isImage(prevSibling)) {
    withText(tr, pos - prevSibling.nodeSize, prevSibling)
    withText(tr, pos, node)
    return tr
  }
  if ($p.parent.childCount !== 1 || $p.depth < 1) return null
  const box = state.doc.resolve($p.before())
  let i = box.index() - 1
  let end = $p.before()
  while (i >= 0 && box.parent.child(i).type.name === 'paragraph' && box.parent.child(i).content.size === 0) {
    end -= box.parent.child(i--).nodeSize
  }
  const prev = i >= 0 ? box.parent.child(i) : null
  const last = prev?.type.name === 'paragraph' ? prev.lastChild : null
  if (!isImage(last)) return null
  const prevEnd = end - 1 // inside that paragraph, at its end
  const moved = node.type.create({
    ...node.attrs,
    alt: wrapOf(node) === 'inline' ? changeImageAlt(String(node.attrs.alt ?? ''), { wrap: 'with-text' }) : node.attrs.alt,
  })
  tr.delete($p.before(), $p.after())
  withText(tr, prevEnd - last.nodeSize, last)
  tr.insert(prevEnd, moved)
  return tr.setSelection(TextSelection.create(tr.doc, prevEnd + 1))
}

/** 나란히: the picture with this file goes beside the one before it */
export function makeBeside(editor: Editor, src: string): boolean {
  const hit = findImage(editor.state.doc, src)
  const tr = hit && besideTr(editor.state, hit.pos)
  if (!tr) return false
  editor.view.dispatch(tr.scrollIntoView())
  return true
}

/** 새 줄에: the picture takes its own line again */
export function makeOwnLine(editor: Editor, src: string): void {
  const hit = findImage(editor.state.doc, src)
  if (!hit) return
  const tr = editor.state.tr
  setAlt(tr, hit.pos, hit.node, { wrap: 'inline' })
  if (tr.docChanged) editor.view.dispatch(tr)
}

/** the pictures side by side in the paragraph of the picture at `pos` */
function rowAt(state: EditorState, pos: number): Hit[] {
  const $p = state.doc.resolve(pos)
  const row: Hit[] = []
  $p.parent.forEach((node, offset) => {
    if (isImage(node) && wrapOf(node) === 'with-text') row.push({ pos: $p.start() + offset, node })
  })
  return row
}

/** widths before a row was shrunk (per file, noted on the first shrink); "다음 줄로" puts them back */
const beforeShrink = new Map<string, number | null>()

/** the picture's width on screen: its set width, else its own width */
function shownWidth(editor: Editor, hit: Hit, natural: ReadonlyMap<string, number>): number {
  const set = widthOf(hit.node)
  if (set) return set
  const src = String(hit.node.attrs.src)
  const dom = editor.view.nodeDOM(hit.pos) as HTMLElement | null
  const img = dom instanceof HTMLImageElement ? dom : dom?.querySelector?.('img')
  return natural.get(src) ?? (img?.naturalWidth || 200)
}

/** 줄여서 한 줄에: a row wider than `avail` has all its pictures shrunk by the same ratio */
export function shrinkRow(
  editor: Editor,
  pos: number,
  avail: number,
  natural: ReadonlyMap<string, number> = new Map(),
): void {
  const row = rowAt(editor.state, pos)
  if (row.length < 2 || avail <= 0) return
  const shown = row.map((r) => shownWidth(editor, r, natural))
  const fitted = fitRow(shown, avail, ROW_GAP)
  const tr = editor.state.tr
  row.forEach((r, i) => {
    if (fitted[i] === shown[i]) return
    const src = String(r.node.attrs.src)
    if (!beforeShrink.has(src)) beforeShrink.set(src, widthOf(r.node))
    setAlt(tr, r.pos, r.node, { width: fitted[i] })
  })
  if (tr.docChanged) editor.view.dispatch(tr)
}

/** 다음 줄로: the shrunk row of this picture goes back to its widths before */
export function unshrinkRow(editor: Editor, src: string): void {
  const hit = findImage(editor.state.doc, src)
  if (!hit) return
  const tr = editor.state.tr
  for (const r of rowAt(editor.state, hit.pos)) {
    const key = String(r.node.attrs.src)
    if (!beforeShrink.has(key)) continue
    setAlt(tr, r.pos, r.node, { width: beforeShrink.get(key) ?? null })
    beforeShrink.delete(key)
  }
  if (tr.docChanged) editor.view.dispatch(tr)
}

/** the width the row of the picture at `pos` can fill (its paragraph's width on screen) */
export function rowWidth(editor: Editor, pos: number): number {
  const $p = editor.state.doc.resolve(pos)
  if ($p.depth < 1) return 0
  const para = editor.view.nodeDOM($p.before()) as HTMLElement | null
  return para?.clientWidth ?? 0
}

// ── a picture put into the picture before it (the old wordpad's pasteIntoPrevious and separate)

/** the record of a merged picture's originals, kept in its title; null when it has none */
export const layersOf = (node: PMNode): Layers | null =>
  parseLayers(typeof node.attrs.title === 'string' ? node.attrs.title : null)

/** writes the record of the merged picture with this file; false when it is not in the chapter */
export function setLayers(editor: Editor, src: string, layers: Layers): boolean {
  const hit = findImage(editor.state.doc, src)
  if (!hit) return false
  editor.view.dispatch(
    editor.state.tr.setNodeMarkup(hit.pos, undefined, { ...hit.node.attrs, title: formatLayers(layers) }),
  )
  return true
}

/**
 * 앞 그림 안에 넣기, first half: takes the picture with this file out of the chapter (with its
 * paragraph when it is alone there) and returns the picture before it, which the paint window then
 * opens with this one on top. Null, and nothing changes, when no picture is before it.
 */
export function takeOutForInto(editor: Editor, src: string): Hit & { src: string } | null {
  const hit = findImage(editor.state.doc, src)
  const prev = hit && imageBefore(editor.state.doc, hit.pos)
  if (!hit || !prev) return null
  const tr = editor.state.tr
  const $p = tr.doc.resolve(hit.pos)
  if ($p.parent.childCount === 1 && $p.depth >= 1) tr.delete($p.before(), $p.after())
  else tr.delete(hit.pos, hit.pos + hit.node.nodeSize)
  editor.view.dispatch(tr)
  // the picture before is ahead of what went, so its place is the same
  const node = editor.state.doc.nodeAt(prev.pos)
  return node ? { pos: prev.pos, node, src: String(node.attrs.src) } : null
}

/**
 * 떼어 내기: the merged picture at `pos` becomes its base and the pictures put in, side by side, at the
 * scale it is shown (`natural` = the merged picture's own width). Null when it has no record.
 */
export function separateTr(state: EditorState, pos: number, natural: number): Transaction | null {
  const node = state.doc.nodeAt(pos)
  if (!isImage(node)) return null
  const l = layersOf(node)
  if (!l) return null
  const shown = widthOf(node)
  const k = natural > 0 ? (shown ?? natural) / natural : 1
  const type = node.type
  const alt = String(node.attrs.alt ?? '')
  const nodes = [
    type.create({
      ...node.attrs,
      src: l.base,
      title: null,
      alt: wrapOf(node) === 'inline' ? changeImageAlt(alt, { wrap: 'with-text' }) : alt,
    }),
    ...l.items.map((i) =>
      type.create({
        src: i.file,
        alt: imageAlt('그림', Math.max(MIN_IMAGE_WIDTH, Math.round(i.w * k)), 'with-text'),
      }),
    ),
  ]
  return state.tr.replaceWith(pos, pos + node.nodeSize, nodes)
}
