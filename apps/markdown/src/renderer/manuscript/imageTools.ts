// wordpad2 fork: changing a chapter picture's width and wrap, written into its name `name|width|wrap`
import type { Editor } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'
import { changeImageAlt, type ImageWrap } from '@wordpad2/manuscript'

export interface ImageAtPos {
  alt: string
  src: string
}

/** The picture at `pos`, or null when something else is there */
export function imageAt(state: EditorState, pos: number): ImageAtPos | null {
  if (pos < 0 || pos > state.doc.content.size) return null
  const node = state.doc.nodeAt(pos)
  if (!node || node.type.name !== 'image') return null
  return { alt: String(node.attrs.alt ?? ''), src: String(node.attrs.src ?? '') }
}

/** Gives the picture at `pos` a new width (null = its own size) or wrap; false when no picture is there */
export function setImageLayout(
  editor: Editor,
  pos: number,
  change: { width?: number | null; wrap?: ImageWrap },
): boolean {
  const found = imageAt(editor.state, pos)
  const node = found ? editor.state.doc.nodeAt(pos) : null
  if (!found || !node) return false
  const alt = changeImageAlt(found.alt, change)
  if (alt === found.alt) return true
  editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, alt }))
  return true
}
