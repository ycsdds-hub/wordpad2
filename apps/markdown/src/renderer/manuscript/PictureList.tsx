// wordpad2 fork: the picture list at the right of the paint window, ported from wordpad
// (ui/DrawingChrome.tsx's list and Thumb)
import { useEffect, useState } from 'react'
import type { Asset } from '@wordpad2/manuscript'
import { shownImageSrc } from '../editor/localImage'
import { useManuscriptText } from './strings'

export function PictureList(props: {
  list: () => Promise<Asset[]>
  onPlace: (a: Asset) => void
  /** whether it is gone */
  onRemove: (a: Asset) => Promise<boolean>
}) {
  const tx = useManuscriptText()
  const [pictures, setPictures] = useState<Asset[]>([])
  const [failed, setFailed] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    props.list().then(
      (found) => live && setPictures(found),
      (err: unknown) => live && setFailed(err instanceof Error ? err.message : String(err)),
    )
    return () => {
      live = false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const remove = async (a: Asset) => {
    if (await props.onRemove(a)) setPictures((now) => now.filter((x) => x.id !== a.id))
  }

  return (
    <aside className="wp-paint-pictures" aria-label={tx('paintPictures')}>
      <strong>{tx('paintPictures')}</strong>
      {pictures.length === 0 ? <p>{failed ?? tx('paintPicturesEmpty')}</p> : null}
      <ul>
        {pictures.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className="wp-paint-thumb"
              title={tx('paintPicturePlaceHint', { size: `${a.width}×${a.height}` })}
              aria-label={tx('paintPicturePlace', { name: a.name })}
              onClick={() => props.onPlace(a)}
            >
              <img src={shownImageSrc(a.file)} alt="" loading="lazy" draggable={false} />
              <span>{a.name}</span>
            </button>
            <button
              type="button"
              className="wp-paint-thumb-remove"
              title={tx('paintPictureRemoveHint')}
              aria-label={tx('paintPictureRemove', { name: a.name })}
              onClick={() => void remove(a)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
