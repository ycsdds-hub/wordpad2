/**
 * Word-style continuous text selection across table cells (genoffice#2329).
 *
 * prosemirror-tables hijacks every drag that starts inside a cell: its
 * document-level mousemove listener dispatches a `CellSelection` the moment
 * the pointer enters another cell, and even a drag aimed *out* of the table
 * collapses into a one-cell selection. The text selection therefore "stops at
 * the cell boundary" and jumps to whole cells. Word instead extends the text
 * selection continuously — partial content of each crossed cell, structure
 * untouched.
 *
 * Chromium extends a native text selection across cell boundaries on its own;
 * the only thing in the way is that hijack. This extension tracks drags that
 * start inside a cell's text and, once the pointer leaves that cell,
 * `stopImmediatePropagation()`s the document-level mousemove in the capture
 * phase, before it reaches prosemirror-tables' bubble listener, with a
 * `posAtCoords` dispatch as the clamp-proof fallback. Drags that stay inside
 * the anchor cell pass through untouched, as do shift-clicks (prosemirror-
 * tables' extend-to-cell flow) and ctrl/⌘ clicks (multi-select).
 *
 * wordpad2 fork: a drag that stays inside the table selects whole cells again
 * (the owner's choice), so they can be merged or shaded right after it. Only a
 * drag that leaves the table, or enters a nested one, selects text.
 *
 * A cross-cell selection then behaves like Word's: deleting or typing over it
 * clears the covered text per cell and keeps every cell it crossed, and an
 * IME composition over it starts on a collapsed caret.
 */
import { Extension } from '@tiptap/core'
import type { Node as PmNode, ResolvedPos } from '@tiptap/pm/model'
import {
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type EditorState,
  type Transaction,
} from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { CellSelection, columnResizingPluginKey } from '@tiptap/pm/tables'

/** the nearest table cell (or header cell) a resolved position sits in */
function cellAncestor($pos: ResolvedPos): PmNode | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth)
    const role = node.type.spec.tableRole
    if (role === 'cell' || role === 'header_cell') return node
  }
  return null
}

/**
 * Whether the `from..to` range behaves like one Word selection crossing cell
 * boundaries: its ends sit in different cells, or one end sits in a cell and
 * the other outside any table. Both get the structure-preserving deletion.
 */
export function selectionCrossesCellBoundary(doc: PmNode, from: number, to: number): boolean {
  if (from === to) return false
  const a = cellAncestor(doc.resolve(from))
  const b = cellAncestor(doc.resolve(to))
  // null === null: both ends outside any table, nothing to preserve
  return (a === null) !== (b === null) || (a !== null && b !== null && a !== b)
}

/**
 * The text spans `from..to` covers, one per textblock, in document order.
 * Deletion walks these instead of replacing the whole range, so the cells
 * between the ends keep their paragraphs (emptied where fully covered) and
 * the table structure survives — Word's own behaviour.
 */
export function cellDeletionSpans(
  doc: PmNode,
  from: number,
  to: number,
): { from: number; to: number }[] {
  const spans: { from: number; to: number }[] = []
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.isTextblock) {
      const lo = Math.max(from, pos + 1)
      const hi = Math.min(to, pos + node.nodeSize - 1)
      if (hi > lo) spans.push({ from: lo, to: hi })
      return false
    }
    return true
  })
  return spans
}

/// One transaction that removes every text span `from..to` covers and inserts
/// `text` where the selection began (empty text = plain deletion). Deleting in
/// reverse keeps the earlier spans' positions valid; the first span starts at
/// the smallest position and survives them all. The caret parks at the end of
/// the inserted text.
function clearSpansTr(state: EditorState, from: number, to: number, text: string): Transaction {
  const tr = state.tr
  const spans = cellDeletionSpans(state.doc, from, to)
  for (const span of [...spans].reverse()) tr.delete(span.from, span.to)
  const caret = spans.length ? spans[0].from : from
  if (text) tr.insertText(text, caret)
  tr.setSelection(TextSelection.create(tr.doc, caret + text.length))
  tr.scrollIntoView()
  return tr
}

/**
 * Delete the covered text of a cross-cell selection cell by cell, keep the
 * structure, and park the caret where the selection began. Returns false for
 * selections that are not cross-cell, leaving them to the default handling.
 */
export function deleteCrossCellSelection(view: EditorView): boolean {
  const { state } = view
  if (!(state.selection instanceof TextSelection) || state.selection.empty) return false
  const { from, to } = state.selection
  if (!selectionCrossesCellBoundary(state.doc, from, to)) return false
  view.dispatch(clearSpansTr(state, from, to, ''))
  return true
}

/**
 * wordpad2 fork: typing (or starting an IME) over selected cells clears them
 * all and starts in the first one, as it does over a cross-cell text
 * selection. Left alone, ProseMirror replaces only the cell the drag ended in.
 */
export function replaceSelectedCells(view: EditorView, text: string): boolean {
  const { state } = view
  if (!(state.selection instanceof CellSelection)) return false
  const ranges = [...state.selection.ranges].sort((a, b) => a.$from.pos - b.$from.pos)
  const caret = Selection.findFrom(ranges[0].$from, 1, true)?.from
  if (caret === undefined) return false
  const tr = state.tr
  for (const { $from, $to } of ranges.reverse()) {
    for (const span of cellDeletionSpans(state.doc, $from.pos, $to.pos).reverse()) {
      tr.delete(span.from, span.to)
    }
  }
  if (text) tr.insertText(text, caret)
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, caret + text.length)).scrollIntoView())
  return true
}

const dragKey = new PluginKey('crossCellDrag')

export const CrossCellDrag = Extension.create({
  name: 'crossCellDrag',

  addProseMirrorPlugins() {
    /// the drag this extension owns, armed by a plain mousedown inside a
    /// cell; null whenever no drag is in flight
    let drag: {
      anchorCell: Element
      anchorPos: number
      onMove: (event: MouseEvent) => void
      onUp: () => void
      root: Document
    } | null = null

    const cleanup = (): void => {
      if (!drag) return
      drag.root.removeEventListener('mousemove', drag.onMove, true)
      drag.root.removeEventListener('mouseup', drag.onUp, true)
      drag = null
    }

    const cellFromTarget = (view: EditorView, target: EventTarget | null): Element | null => {
      if (!(target instanceof Element)) return null
      if (!view.dom.contains(target)) return null
      return target.closest('td,th')
    }

    return [
      new Plugin({
        key: dragKey,
        props: {
          handleDOMEvents: {
            mousedown: (view, event) => {
              const mouse = event as MouseEvent
              // wordpad2 fork: a right press on selected cells keeps them for the menu;
              // Chromium would move the caret there first
              if (
                mouse.button === 2 &&
                view.state.selection instanceof CellSelection &&
                mouse.target instanceof Element &&
                mouse.target.closest('.selectedCell')
              ) {
                mouse.preventDefault()
                return true
              }
              // ctrl/⌘ is multi-select, shift-click is prosemirror-tables'
              // extend-to-cell — both keep their existing flows
              if (mouse.button !== 0 || mouse.ctrlKey || mouse.metaKey || mouse.shiftKey) {
                return false
              }
              const anchorCell = cellFromTarget(view, mouse.target)
              if (!anchorCell) return false
              // the column-resize handle owns drags starting on the cell edge
              const resize = columnResizingPluginKey.getState(view.state) as
                { activeHandle?: number } | undefined
              if (resize && (resize.activeHandle ?? -1) !== -1) return false
              const coords = view.posAtCoords({ left: mouse.clientX, top: mouse.clientY })
              if (!coords) return false
              cleanup()
              const anchorPos = coords.pos
              const root = view.dom.ownerDocument ?? document
              const onMove = (move: MouseEvent): void => {
                if (!(move.buttons & 1)) return cleanup()
                // pass the event through while the pointer stays in the cell
                // the drag started in; once it crosses into another cell (or
                // the gutter, or outside the table) stop it before it reaches
                // prosemirror-tables' bubble listener, which would otherwise
                // swap the text selection for a cell-selection rectangle
                if (cellFromTarget(view, move.target) === anchorCell) return
                // wordpad2 fork: another cell of the same table is prosemirror-tables' own
                if (
                  move.target instanceof Element &&
                  move.target.closest('table') === anchorCell.closest('table')
                ) {
                  return
                }
                move.stopImmediatePropagation()
                // keep the selection crossing even where the native drag would
                // clamp: the head follows the pointer, the anchor stays put
                const coords = view.posAtCoords({ left: move.clientX, top: move.clientY })
                if (!coords || coords.pos === anchorPos) return
                if (anchorPos > view.state.doc.content.size) return
                const { anchor, head } =
                  coords.pos >= anchorPos
                    ? { anchor: anchorPos, head: coords.pos }
                    : { anchor: coords.pos, head: anchorPos }
                view.dispatch(
                  view.state.tr.setSelection(TextSelection.create(view.state.doc, anchor, head)),
                )
              }
              const onUp = (): void => cleanup()
              drag = { anchorCell, anchorPos, onMove, onUp, root }
              root.addEventListener('mousemove', onMove, true)
              root.addEventListener('mouseup', onUp, true)
              return false
            },
            compositionstart: (view) => {
              // an IME replacing a cross-cell selection reaches PM as one
              // structural DOM replace; clear the covered text per cell first
              // so the composition starts on a collapsed caret like any other
              if (!replaceSelectedCells(view, '')) deleteCrossCellSelection(view)
              return false
            },
          },
          handleKeyDown: (view, event) => {
            // wordpad2 fork: an IME letter (229) clears the cells before its composition
            // starts; emptying them under a live composition leaves a stray jamo
            if (
              event.keyCode === 229 &&
              event.code.startsWith('Key') &&
              !(event.ctrlKey || event.altKey || event.metaKey)
            ) {
              replaceSelectedCells(view, '')
              return false
            }
            if (event.key !== 'Backspace' && event.key !== 'Delete') return false
            return deleteCrossCellSelection(view)
          },
          handleTextInput: (view, from, to, text) => {
            if (replaceSelectedCells(view, text)) return true
            const { state } = view
            if (from === to || !selectionCrossesCellBoundary(state.doc, from, to)) return false
            view.dispatch(clearSpansTr(state, from, to, text))
            return true
          },
        },
      }),
    ]
  },
})
