/** wordpad2 fork: shapes go with their table cells through the clipboard (cell-shapes.ts) */
import { Extension } from '@tiptap/core'
import { Fragment, Slice, type Node as ProseMirrorNode } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { CellSelection } from '@tiptap/pm/tables'
import { copiedCell, pastedCell } from './cell-shapes'
import { cleanOdtPaste } from './odt-guard'

type MapCell = (cell: ProseMirrorNode) => ProseMirrorNode

function mapCells(fragment: Fragment, map: MapCell): Fragment {
  const nodes: ProseMirrorNode[] = []
  fragment.forEach((node) => {
    const role = node.type.spec.tableRole
    if (role === 'cell' || role === 'header_cell') nodes.push(map(node))
    else nodes.push(role ? node.copy(mapCells(node.content, map)) : node)
  })
  return Fragment.fromArray(nodes)
}
const mapSlice = (slice: Slice, map: MapCell) =>
  new Slice(mapCells(slice.content, map), slice.openStart, slice.openEnd)

export const CellShapeClipboard = Extension.create({
  name: 'cellShapeClipboard',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          transformCopied: (slice) => mapSlice(slice, copiedCell),
          // an ODT document takes no text boxes, and these come after the editor cleaned the paste
          transformPasted: (slice, view) =>
            cleanOdtPaste(mapSlice(slice, pastedCell), view.state.schema),
        },
        // a cut empties the cells but leaves them standing: their shapes are gone from them too
        appendTransaction: (transactions, before, after) => {
          const { selection } = before
          if (!(selection instanceof CellSelection)) return null
          if (!transactions.some((tr) => tr.getMeta('uiEvent') === 'cut')) return null
          const tr = after.tr
          selection.forEachCell((_cell, was) => {
            const pos = transactions.reduce((at, { mapping }) => mapping.map(at), was)
            const cell = after.doc.nodeAt(pos)
            const empty = cell?.childCount === 1 && cell.firstChild!.content.size === 0
            if (empty && cell.attrs.origCell) tr.setNodeAttribute(pos, 'origCell', null)
          })
          return tr.docChanged ? tr : null
        },
      }),
    ]
  },
})
