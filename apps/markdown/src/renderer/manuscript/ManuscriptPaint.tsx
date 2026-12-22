// wordpad2 fork: opens the paint window on a chapter picture (or a new drawing) and keeps the
// picture in the text pointing at the saved file
import { useMemo, useRef } from 'react'
import type { Editor } from '@tiptap/core'
import type { ManuscriptBridge } from '../../shared/manuscript-ipc'
import {
  changeImageAlt,
  parseImageAlt,
  type Asset,
  type Layer,
  type ProjectStore,
} from '@wordpad2/manuscript'
import { bumpImageVersion, shownImageSrc } from '../editor/localImage'
import { NEW_DRAWING, listPictures, removePicture, saveDrawingFile } from './drawings'
import { layersOf, setLayers } from './pasteImages'
import { PaintWindow } from './PaintWindow'
import { storeFromBridge } from './session'
import { useManuscriptText } from './strings'

/** the picture the window draws on: its file as the chapter names it, and about where it is */
export interface PaintTarget {
  src: string
  pos: number
  /** a picture file laid on top to place (앞 그림 안에 넣기) */
  stamp?: string
}

/** the position of the picture with this file, the one nearest `near` */
export function findImagePos(editor: Editor, src: string, near: number): number | null {
  let best: number | null = null
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'image' && node.attrs.src === src) {
      if (best === null || Math.abs(pos - near) < Math.abs(best - near)) best = pos
    }
  })
  return best
}

/** a white PNG of a new drawing's size */
async function blankPng(w: number, h: number): Promise<Uint8Array> {
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const g = c.getContext('2d')
  if (g) {
    g.fillStyle = '#ffffff'
    g.fillRect(0, 0, w, h)
  }
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'))
  if (!blob) throw new Error('PNG')
  return new Uint8Array(await blob.arrayBuffer())
}

/** puts a new blank drawing in its own paragraph at the cursor; where it is, or null */
export async function insertDrawing(
  editor: Editor,
  store: ProjectStore,
): Promise<PaintTarget | null> {
  const file = await saveDrawingFile(
    store,
    null,
    await blankPng(NEW_DRAWING.width, NEW_DRAWING.height),
    NEW_DRAWING,
  )
  if (editor.isDestroyed) return null
  const at = editor.state.selection.from
  // a drawing gets a paragraph of its own (beside text, the text would sit at its bottom)
  editor
    .chain()
    .focus()
    .insertContent({
      type: 'paragraph',
      content: [{ type: 'image', attrs: { src: file, alt: '그림판' } }],
    })
    .run()
  const pos = findImagePos(editor, file, at)
  return pos === null ? null : { src: file, pos }
}

export function ManuscriptPaint(props: {
  editor: Editor
  bridge: ManuscriptBridge
  target: PaintTarget
  onClose: () => void
}) {
  const { editor, bridge, target } = props
  const tx = useManuscriptText()
  const store = useMemo(() => storeFromBridge(bridge, 'paint'), [bridge])
  // the file the picture points at now (a JPG drawn on becomes a new PNG)
  const current = useRef(target.src)
  const lastWidth = useRef<number | null>(null)

  const load = async (): Promise<Blob | null> => {
    const bytes = await store.readBytes(target.src)
    if (!bytes) return null
    const blob = new Blob([bytes as BlobPart])
    // the width the picture's set width was chosen against
    lastWidth.current = await createImageBitmap(blob).then(
      (b) => b.width,
      () => null,
    )
    return blob
  }

  const save = async (
    png: Blob,
    size: { width: number; height: number },
  ): Promise<string | null> => {
    try {
      const was = current.current
      const file = await saveDrawingFile(store, was, new Uint8Array(await png.arrayBuffer()), size)
      current.current = file
      bumpImageVersion(file)
      if (editor.isDestroyed) return null
      const pos = findImagePos(editor, was, target.pos)
      if (pos === null) return null
      const node = editor.state.doc.nodeAt(pos)
      if (!node) return null
      // a picture shown at a set width keeps its scale when the canvas width changes
      const alt = parseImageAlt(node.attrs.alt as string | null)
      const before = lastWidth.current
      lastWidth.current = size.width
      const width =
        alt.width && before && before !== size.width
          ? Math.max(1, Math.round((alt.width / before) * size.width))
          : alt.width
      const nextAlt =
        width !== alt.width
          ? changeImageAlt(node.attrs.alt as string | null, { width })
          : node.attrs.alt
      if (file !== was || nextAlt !== node.attrs.alt) {
        editor.view.dispatch(
          editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: file, alt: nextAlt }),
        )
      } else {
        // same file, same name: only the picture changed, so show it anew
        const dom = editor.view.nodeDOM(pos)
        const img =
          dom instanceof HTMLImageElement
            ? dom
            : (dom as HTMLElement | null)?.querySelector?.('img')
        if (img) img.src = shownImageSrc(file)
      }
      return null
    } catch (err) {
      return tx('paintSaveFailed', { error: err instanceof Error ? err.message : String(err) })
    }
  }

  // a laid-on picture placed: the first time, the picture before it is kept as the base drawing;
  // the record of the originals goes in the picture's title (one change after another)
  const layering = useRef<Promise<void>>(Promise.resolve())
  const onLayer = (before: Blob, layer: Layer) => {
    layering.current = layering.current.then(async () => {
      try {
        const pos = findImagePos(editor, current.current, target.pos)
        const node = pos === null ? null : editor.state.doc.nodeAt(pos)
        if (!node || editor.isDestroyed) return
        const cur = layersOf(node)
        let base = cur?.base ?? null
        if (!base) {
          const bitmap = await createImageBitmap(before)
          const size = { width: bitmap.width, height: bitmap.height }
          bitmap.close()
          base = await saveDrawingFile(
            store,
            null,
            new Uint8Array(await before.arrayBuffer()),
            size,
          )
        }
        if (editor.isDestroyed) return
        // read again: the picture may have been saved meanwhile
        const now = findImagePos(editor, current.current, target.pos)
        const nowNode = now === null ? null : editor.state.doc.nodeAt(now)
        const items = [...(nowNode ? (layersOf(nowNode)?.items ?? []) : (cur?.items ?? [])), layer]
        setLayers(editor, current.current, { base, items })
      } catch (err) {
        console.warn('[wordpad2] merged picture record not saved:', err)
      }
    })
  }
  const stampOf = (file: string) => ({
    file,
    load: async () => {
      const bytes = await store.readBytes(file)
      return bytes ? new Blob([bytes as BlobPart]) : null
    },
  })

  const remove = async (a: Asset): Promise<string | null> => {
    try {
      await layering.current // a picture just placed is in the text only after this
      const used = await removePicture(store, a.file, JSON.stringify(editor.getJSON()))
      if (!used) return null
      return used.chapters
        ? tx('paintPictureInChapters', { name: a.name, count: String(used.chapters) })
        : tx('paintPictureInSnapshots', { name: a.name })
    } catch (err) {
      return tx('paintPictureRemoveFailed', {
        error: err instanceof Error ? err.message : String(err),
      })
    }
  }

  return (
    <PaintWindow
      load={load}
      blank={NEW_DRAWING}
      save={save}
      stamp={target.stamp ? stampOf(target.stamp) : undefined}
      pictures={{ list: () => listPictures(store), stamp: stampOf, remove }}
      onLayer={onLayer}
      onClose={() => {
        props.onClose()
        editor.view.focus()
      }}
    />
  )
}
