/**
 * wordpad2: one chapter's snapshots inside the manuscript pane. Keeping the
 * current text saves the chapter first; comparing shows the words that changed
 * since the snapshot; restoring keeps the replaced text as an automatic
 * snapshot (the old wordpad app's rules).
 */
import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import {
  diffWords,
  type DiffPart,
  type ProjectStore,
  type SceneNode,
  type Snapshot,
} from '@wordpad2/manuscript'
import { IconTrash } from '../../../../docs/src/renderer/components/icons'
import { deleteSnapshot, loadSnapshots, restoreSnapshot, takeSnapshot } from './tools'
import { useManuscriptText } from './strings'

const when = (iso: string, lang: string): string =>
  new Date(iso).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' })

export function SnapshotView({
  store,
  scene,
  lang,
  saveNow,
  reload,
  onBack,
}: {
  store: ProjectStore
  scene: SceneNode
  lang: string
  /** write the open chapter's unsaved edits first; false = could not */
  saveNow: () => Promise<boolean>
  /** show the chapter file again in the editor after a restore */
  reload: () => Promise<void>
  onBack: () => void
}): ReactElement {
  const tx = useManuscriptText()
  const [items, setItems] = useState<Snapshot[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [shown, setShown] = useState<{ id: string; parts: DiffPart[] } | null>(null)

  useEffect(() => {
    let live = true
    setItems(null)
    setShown(null)
    loadSnapshots(store, scene)
      .then((list) => live && setItems(list))
      .catch((e: unknown) => live && setError(tx('manuscriptSnapshotFailed', { error: String(e) })))
    return () => {
      live = false
    }
    // tx changes with the language only; the list belongs to the chapter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, scene.id])

  const run = async (work: () => Promise<void>): Promise<void> => {
    setBusy(true)
    try {
      await work()
      setError(null)
    } catch (e) {
      setError(tx('manuscriptSnapshotFailed', { error: String(e) }))
    } finally {
      setBusy(false)
    }
  }

  const take = () =>
    run(async () => {
      if (!(await saveNow())) throw new Error(tx('manuscriptSaveFirst'))
      setItems(await takeSnapshot(store, scene, name))
      setName('')
    })

  const compare = (s: Snapshot) =>
    run(async () => {
      if (shown?.id === s.id) {
        setShown(null)
        return
      }
      await saveNow()
      const now = (await store.read(scene.file)) ?? ''
      setShown({ id: s.id, parts: diffWords(s.text, now) })
    })

  const restore = (s: Snapshot) => {
    if (!window.confirm(tx('manuscriptRestoreAsk', { name: s.name || when(s.at, lang) }))) return
    void run(async () => {
      if (!(await saveNow())) throw new Error(tx('manuscriptSaveFirst'))
      setItems(await restoreSnapshot(store, scene, s))
      setShown(null)
      await reload()
    })
  }

  const remove = (s: Snapshot) => {
    if (!window.confirm(tx('manuscriptDeleteSnapshotAsk'))) return
    void run(async () => {
      setItems(await deleteSnapshot(store, scene, s.id))
      if (shown?.id === s.id) setShown(null)
    })
  }

  return (
    <div className="wp-ms-snaps">
      <div className="wp-ms-tools">
        <button type="button" className="wp-ms-tool" onClick={onBack}>
          {tx('manuscriptBack')}
        </button>
        <span className="wp-ms-snaps-title" title={scene.title}>
          {scene.title}
        </span>
      </div>
      <form
        className="wp-ms-snap-form"
        onSubmit={(e) => {
          e.preventDefault()
          void take()
        }}
      >
        <input
          className="wp-ms-input"
          aria-label={tx('manuscriptSnapshotName')}
          placeholder={tx('manuscriptSnapshotName')}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="wp-ms-tool" disabled={busy || items === null}>
          {tx('manuscriptTakeSnapshot')}
        </button>
      </form>
      {error && (
        <div className="wp-ms-notice" role="status">
          {error}
        </div>
      )}
      {items !== null && items.length === 0 && (
        <p className="wp-ms-hint">{tx('manuscriptSnapshotEmpty')}</p>
      )}
      {items !== null && items.some((s) => s.auto) && (
        <p className="wp-ms-hint">{tx('manuscriptSnapshotAutoNote')}</p>
      )}
      <ul className="wp-ms-snap-list">
        {(items ?? []).map((s) => (
          <li key={s.id} className={shown?.id === s.id ? 'selected' : undefined}>
            <div className="wp-ms-snap-name">
              <span>{s.name || when(s.at, lang)}</span>
              {s.auto && <span className="wp-ms-snap-auto">{tx('manuscriptSnapshotAuto')}</span>}
            </div>
            {s.name && <div className="wp-ms-snap-when">{when(s.at, lang)}</div>}
            <div className="wp-ms-snap-actions">
              <button
                type="button"
                className="wp-ms-tool"
                aria-pressed={shown?.id === s.id}
                disabled={busy}
                onClick={() => void compare(s)}
              >
                {tx('manuscriptCompare')}
              </button>
              <button
                type="button"
                className="wp-ms-tool"
                disabled={busy}
                onClick={() => restore(s)}
              >
                {tx('manuscriptRestore')}
              </button>
              <span className="wp-ms-spacer" />
              <button
                type="button"
                className="wp-ms-icon"
                title={tx('manuscriptRemove')}
                aria-label={tx('manuscriptRemove')}
                disabled={busy}
                onClick={() => remove(s)}
              >
                <IconTrash size={16} />
              </button>
            </div>
            {shown?.id === s.id && (
              <div className="wp-ms-diff" aria-label={tx('manuscriptDiffTitle')}>
                {shown.parts.map((part, i) =>
                  part.kind === 'same' ? (
                    <span key={i}>{part.text}</span>
                  ) : part.kind === 'add' ? (
                    <ins key={i}>{part.text}</ins>
                  ) : (
                    <del key={i}>{part.text}</del>
                  ),
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
