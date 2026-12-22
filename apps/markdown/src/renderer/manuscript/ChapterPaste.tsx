// wordpad2 fork: while a manuscript chapter is open, pictures pasted or dropped into it are saved in
// the manuscript (assets/ and assets.json) and placed by the paste choices; the paste options bar
// then sits under the last one
import { useEffect, useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import type { ManuscriptBridge } from '../../shared/manuscript-ipc'
import { MAX_PASTED_IMAGE_BYTES } from '../../shared/ipc'
import { setChapterPictureHandler } from '../editor/localImage'
import { showToast } from '../components/toast-bus'
import { t } from '../i18n/locale'
import { pasteChapterPictures } from './pastePictures'
import { PasteOptions } from './PasteOptions'
import type { PaintTarget } from './ManuscriptPaint'
import { imageGapPlugin, imageGapPluginKey, takeOutForInto } from './pasteImages'
import { storeFromBridge } from './session'
import { useManuscriptText } from './strings'

export function ChapterPaste(props: {
  editor: Editor | null
  bridge: ManuscriptBridge | undefined
  enabled: boolean
  /** open the paint window on the picture before, with this one laid on top */
  onPaintInto: (target: PaintTarget) => void
}) {
  const { editor, bridge, enabled, onPaintInto } = props
  const tx = useManuscriptText()
  const txRef = useRef(tx)
  txRef.current = tx
  const [shown, setShown] = useState<string | null>(null)

  useEffect(() => {
    if (!editor || !bridge || !enabled) {
      setShown(null)
      return
    }
    const store = storeFromBridge(bridge, 'paste')
    let alive = true
    setChapterPictureHandler((files, pos) => {
      setShown(null)
      void pasteChapterPictures(editor, store, files, pos)
        .then((result) => {
          for (const s of result.skipped) {
            showToast(
              s.why === 'too-large'
                ? t('imageTooLarge', { mb: Math.round(MAX_PASTED_IMAGE_BYTES / 1024 / 1024) })
                : txRef.current('pasteFailed', { error: s.error ?? s.name }),
              'error',
            )
          }
          if (alive && result.last) setShown(result.last)
        })
        .catch((err: unknown) => {
          showToast(
            txRef.current('pasteFailed', { error: err instanceof Error ? err.message : String(err) }),
            'error',
          )
        })
    })
    return () => {
      alive = false
      setChapterPictureHandler(null)
    }
  }, [editor, bridge, enabled])

  // before the editor's own Backspace and Delete
  useEffect(() => {
    if (!editor || !enabled) return
    editor.registerPlugin(imageGapPlugin(), (plugin, others) => [plugin, ...others])
    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin(imageGapPluginKey)
    }
  }, [editor, enabled])

  if (!editor || !enabled || !shown) return null
  return (
    <PasteOptions
      key={shown}
      editor={editor}
      src={shown}
      onClose={() => setShown(null)}
      onInto={() => {
        const prev = takeOutForInto(editor, shown)
        if (prev) onPaintInto({ src: prev.src, pos: prev.pos, stamp: shown })
      }}
    />
  )
}
