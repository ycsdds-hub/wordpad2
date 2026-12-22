// wordpad2 fork: pictures pasted or dropped into a manuscript chapter (the old wordpad's insertImages):
// each is saved in the manuscript's assets/ (the original and a PNG drawing copy) and placed by the
// paste choices; a row too wide is shrunk when that is the choice
import type { Editor } from '@tiptap/core'
import { kindOfMime, type ProjectStore } from '@wordpad2/manuscript'
import { MAX_PASTED_IMAGE_BYTES } from '../../shared/ipc'
import { savePastedPicture } from './drawings'
import { findImage, pastePrefs, placePasted, rowWidth, shrinkRow } from './pasteImages'

/** the picture files of a paste or drop */
export function pictureFiles(data: DataTransfer | null | undefined): File[] {
  return Array.from(data?.files ?? []).filter((f) => f.type.startsWith('image/'))
}

/** the picture as a PNG, with its size (drawn from its bytes, so the canvas is never tainted) */
export async function asPng(blob: Blob): Promise<{ png: Uint8Array; width: number; height: number }> {
  const bitmap = await createImageBitmap(blob)
  try {
    const { width, height } = bitmap
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
    if (!out) throw new Error('PNG')
    return { png: new Uint8Array(await out.arrayBuffer()), width, height }
  } finally {
    bitmap.close()
  }
}

export interface PasteResult {
  /** the last picture placed (the paste options bar sits under it), or null when none was */
  last: string | null
  /** pictures left out: too large, or not readable as a picture */
  skipped: { name: string; why: 'too-large' | 'unreadable'; error?: string }[]
}

/** saves and places the pictures one after another; `pos` is where a drop landed */
export async function pasteChapterPictures(
  editor: Editor,
  store: ProjectStore,
  files: readonly File[],
  pos?: number,
): Promise<PasteResult> {
  const prefs = pastePrefs()
  const natural = new Map<string, number>()
  const result: PasteResult = { last: null, skipped: [] }
  for (const f of files) {
    if (f.size > MAX_PASTED_IMAGE_BYTES) {
      result.skipped.push({ name: f.name, why: 'too-large' })
      continue
    }
    let file: string
    let width: number
    try {
      const drawn = await asPng(f)
      width = drawn.width
      const kind = kindOfMime(f.type)
      const original = kind
        ? { bytes: new Uint8Array(await f.arrayBuffer()), kind }
        : { bytes: drawn.png, kind: 'png' as const }
      file = await savePastedPicture(store, original, drawn.png, drawn)
    } catch (err) {
      result.skipped.push({
        name: f.name,
        why: 'unreadable',
        error: err instanceof Error ? err.message : String(err),
      })
      continue
    }
    if (editor.isDestroyed) break
    natural.set(file, width)
    if (!placePasted(editor, file, prefs, result.last ? undefined : pos)) continue
    result.last = file
    if (prefs.overflow === 'shrink') {
      const hit = findImage(editor.state.doc, file)
      if (hit) shrinkRow(editor, hit.pos, rowWidth(editor, hit.pos), natural)
    }
  }
  return result
}
