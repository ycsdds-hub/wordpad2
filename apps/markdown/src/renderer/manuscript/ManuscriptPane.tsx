/**
 * wordpad2: the manuscript pane (Scrivener-style binder). Shows the parts and
 * chapters of an open manuscript folder; clicking a chapter opens its .md file
 * in this tab through the editor's normal open and save path. Without an open
 * manuscript it offers the folder dialog and the recent manuscripts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, ReactElement } from 'react'
import {
  findNode,
  sumCounts,
  type Count,
  type Manifest,
  type NodeId,
  type SceneNode,
  type TreeNode,
} from '@wordpad2/manuscript'
import type { ManuscriptBridge, ManuscriptFolder } from '../../shared/manuscript-ipc'
import { clampOutlineWidth } from '../components/OutlinePane'
import {
  IconCaret,
  IconClock,
  IconClose,
  IconGridlines,
  IconTrash,
} from '../../../../docs/src/renderer/components/icons'
import {
  addChapter,
  addPart,
  chaptersUnder,
  openManuscript,
  removeItem,
  renameItem,
  storeFromBridge,
} from './session'
import { useManuscriptText } from './strings'
import { useI18n } from '../i18n/locale'
import { Corkboard } from './Corkboard'
import { SnapshotView } from './SnapshotView'
import { chapterCounts, setChapterTarget, setManuscriptTarget, setSynopsis } from './tools'
import './manuscript.css'

const PANE_DEFAULT_WIDTH = 248

function folderName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path
}

/** the absolute path of a chapter file, written the way the main process writes it */
export function chapterPath(root: string, file: string): string {
  const sep = root.includes('\\') ? '\\' : '/'
  return `${root.replace(/[\\/]+$/, '')}${sep}${file.split('/').join(sep)}`
}

function samePath(a: string | null, b: string): boolean {
  if (!a) return false
  const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase()
  return norm(a) === norm(b)
}

export interface ManuscriptPaneProps {
  bridge: ManuscriptBridge
  /** the file open in this tab, to mark its chapter */
  filePath: string | null
  /** save the current document if needed, then load the chapter; false = stay */
  onOpenChapter: (rel: string) => Promise<boolean>
  /** the open chapter is about to be deleted: drop it from the tab unsaved */
  onReleaseChapter: () => Promise<void>
  /** whether the tab has unsaved edits (counts refresh after each save) */
  dirty: boolean
  /** write the open document's unsaved edits; false = could not */
  onSaveNow: () => Promise<boolean>
  onClose: () => void
  width?: number
  onResize: (width: number) => void
}

export function ManuscriptPane(props: ManuscriptPaneProps): ReactElement {
  const { bridge, filePath, onOpenChapter, onReleaseChapter, onClose, onResize } = props
  const tx = useManuscriptText()
  const { lang } = useI18n()
  const [view, setView] = useState<'tree' | 'snapshots'>('tree')
  const [boardOpen, setBoardOpen] = useState(false)
  const [counts, setCounts] = useState<ReadonlyMap<NodeId, Count>>(new Map())
  const [goalEditing, setGoalEditing] = useState(false)
  const [folder, setFolder] = useState<ManuscriptFolder | null>(null)
  const [manifest, setManifest] = useState<Manifest | null>(null)
  const [recent, setRecent] = useState<string[]>([])
  const [selected, setSelected] = useState<NodeId | null>(null)
  const [collapsed, setCollapsed] = useState<ReadonlySet<NodeId>>(new Set())
  const [renaming, setRenaming] = useState<NodeId | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const manifestRef = useRef<Manifest | null>(null)
  manifestRef.current = manifest
  // one store per open folder: views that load from it key their effects on it
  const store = useMemo(
    () => (folder ? storeFromBridge(bridge, folder.label) : null),
    [bridge, folder],
  )

  // chapter counts: again whenever the outline changes or the open chapter is saved
  useEffect(() => {
    if (!store || !manifest || props.dirty) return
    let live = true
    void chapterCounts(store, manifest).then((next) => live && setCounts(next))
    return () => {
      live = false
    }
  }, [store, manifest, props.dirty])

  useEffect(() => {
    if (folder) return
    let live = true
    void bridge.recent().then((list) => live && setRecent(list))
    return () => {
      live = false
    }
  }, [bridge, folder])

  const load = useCallback(
    async (picked: ManuscriptFolder | null) => {
      if (!picked) return
      const opened = await openManuscript(storeFromBridge(bridge, picked.label))
      if (!opened.ok) {
        setNotice(tx('manuscriptOpenFailed', { error: opened.error }))
        return
      }
      setNotice(null)
      setFolder(picked)
      setManifest(opened.manifest)
      setCollapsed(new Set())
      // open the first chapter, as the old wordpad app does on a fresh manuscript
      const first = firstChapter(opened.manifest.tree)
      setSelected(first?.id ?? null)
      if (first) await onOpenChapter(first.file)
    },
    [bridge, onOpenChapter, tx],
  )

  const pick = () => void bridge.pick().then(load)
  const reopen = (root: string) =>
    void bridge.openRecent(root).then((picked) => {
      if (!picked) setNotice(tx('manuscriptMissingFolder'))
      return load(picked)
    })

  /** run an outline change, keeping the last good outline on failure */
  const change = async (run: (m: Manifest) => Promise<Manifest>): Promise<void> => {
    const current = manifestRef.current
    if (!current) return
    try {
      setManifest(await run(current))
      setNotice(null)
    } catch (error) {
      setNotice(tx('manuscriptSaveFailed', { error: String(error) }))
    }
  }

  const newChapter = () =>
    void change(async (m) => {
      if (!store) return m
      const { manifest: next, scene } = await addChapter(store, m, selected)
      setSelected(scene.id)
      await onOpenChapter(scene.file)
      return next
    })
  const newPart = () => void change(async (m) => (store ? addPart(store, m) : m))
  const rename = (id: NodeId, title: string) => {
    setRenaming(null)
    void change(async (m) => (store ? renameItem(store, m, id, title) : m))
  }
  const remove = (id: NodeId) => {
    const current = manifestRef.current
    const node = current ? findNode(current.tree, id) : undefined
    if (!current || !node || !store || !folder) return
    const chapters = chaptersUnder(current, id)
    const question =
      node.kind === 'folder'
        ? tx('manuscriptRemovePart', { title: node.title, n: chapters.length })
        : tx('manuscriptRemoveChapter', { title: node.title })
    if (!window.confirm(question)) return
    void change(async (m) => {
      if (chapters.some((c) => samePath(filePath, chapterPath(folder.root, c.file)))) {
        await onReleaseChapter()
      }
      const result = await removeItem(store, m, id)
      if (result.failed.length) {
        setNotice(tx('manuscriptRemoveFailed', { files: result.failed.join(', ') }))
      }
      setSelected(null)
      return result.manifest
    })
  }

  const activeScene = (): SceneNode | undefined =>
    folder && manifest
      ? scenesOf(manifest.tree).find((s) => samePath(filePath, chapterPath(folder.root, s.file)))
      : undefined
  const selectedScene = (): SceneNode | undefined => {
    const node = manifest && selected ? findNode(manifest.tree, selected) : undefined
    return node?.kind === 'scene' ? node : activeScene()
  }
  const isOpenChapter = (scene: SceneNode) =>
    folder !== null && samePath(filePath, chapterPath(folder.root, scene.file))

  const closeManuscript = () => {
    setView('tree')
    setBoardOpen(false)
    setFolder(null)
    setManifest(null)
    setSelected(null)
    setNotice(null)
  }

  const onRowKey = (e: KeyboardEvent<HTMLElement>, node: TreeNode) => {
    if (e.key === 'F2') {
      e.preventDefault()
      setRenaming(node.id)
    } else if (e.key === 'Delete') {
      e.preventDefault()
      remove(node.id)
    }
  }

  const toggle = (id: NodeId) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const renderNodes = (nodes: readonly TreeNode[], depth: number): ReactElement[] =>
    nodes.map((node) => {
      const isActive =
        node.kind === 'scene' &&
        folder !== null &&
        samePath(filePath, chapterPath(folder.root, node.file))
      const open = node.kind === 'folder' && !collapsed.has(node.id)
      return (
        <li key={node.id} role="treeitem" aria-expanded={node.kind === 'folder' ? open : undefined}>
          <div
            className={`wp-ms-row${selected === node.id ? ' selected' : ''}${isActive ? ' active' : ''}`}
            style={{ paddingLeft: 8 + depth * 16 }}
          >
            {node.kind === 'folder' ? (
              <button
                type="button"
                className="wp-ms-caret"
                aria-label={open ? tx('manuscriptCollapse') : tx('manuscriptExpand')}
                onClick={() => toggle(node.id)}
              >
                <span className={open ? 'wp-ms-caret-icon' : 'wp-ms-caret-icon closed'}>
                  <IconCaret size={12} />
                </span>
              </button>
            ) : (
              <span className="wp-ms-caret-space" />
            )}
            {renaming === node.id ? (
              <RenameInput
                initial={node.title}
                onDone={(title) => rename(node.id, title)}
                onCancel={() => setRenaming(null)}
              />
            ) : (
              <button
                type="button"
                className={`wp-ms-label${node.kind === 'folder' ? ' part' : ''}`}
                aria-current={isActive ? 'page' : undefined}
                title={node.kind === 'scene' && node.synopsis ? node.synopsis : node.title}
                onClick={() => {
                  setSelected(node.id)
                  if (node.kind === 'scene' && !isActive) void onOpenChapter(node.file)
                }}
                onDoubleClick={() => setRenaming(node.id)}
                onKeyDown={(e) => onRowKey(e, node)}
              >
                {node.title}
              </button>
            )}
          </div>
          {node.kind === 'folder' && open && node.children.length > 0 && (
            <ul role="group">{renderNodes(node.children, depth + 1)}</ul>
          )}
        </li>
      )
    })

  return (
    <>
      <aside
        className="md-outline wp-ms"
        aria-label={tx('manuscript')}
        style={{ width: clampOutlineWidth(props.width ?? PANE_DEFAULT_WIDTH) }}
      >
        <div className="wp-ms-head">
          <span className="md-outline-title wp-ms-title" title={folder?.root}>
            {manifest?.title ?? tx('manuscript')}
          </span>
          {folder && (
            <button
              type="button"
              className="wp-ms-icon"
              title={tx('manuscriptClose')}
              aria-label={tx('manuscriptClose')}
              onClick={closeManuscript}
            >
              <IconClose size={16} />
            </button>
          )}
          {!folder && (
            <button
              type="button"
              className="wp-ms-icon"
              title={tx('manuscriptHidePane')}
              aria-label={tx('manuscriptHidePane')}
              onClick={onClose}
            >
              <IconClose size={16} />
            </button>
          )}
        </div>
        {notice && (
          <div className="wp-ms-notice" role="status">
            {notice}
          </div>
        )}
        {!folder || !manifest ? (
          <div className="wp-ms-empty">
            <p>{tx('manuscriptEmpty')}</p>
            <button type="button" className="wp-ms-open" onClick={pick}>
              {tx('manuscriptOpenFolder')}
            </button>
            {recent.length > 0 && (
              <>
                <div className="md-outline-title wp-ms-subtitle">{tx('manuscriptRecent')}</div>
                <ul className="wp-ms-recent">
                  {recent.map((root) => (
                    <li key={root}>
                      <button
                        type="button"
                        className="md-outline-item"
                        title={root}
                        onClick={() => reopen(root)}
                      >
                        {folderName(root)}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : view === 'snapshots' && store && selectedScene() ? (
          <SnapshotView
            store={store}
            scene={selectedScene()!}
            lang={lang}
            saveNow={async () => (isOpenChapter(selectedScene()!) ? props.onSaveNow() : true)}
            reload={async () => {
              const scene = selectedScene()!
              if (isOpenChapter(scene)) await onOpenChapter(scene.file)
            }}
            onBack={() => setView('tree')}
          />
        ) : (
          <>
            <div className="wp-ms-tools">
              <button type="button" className="wp-ms-tool" onClick={newChapter}>
                {tx('manuscriptNewChapter')}
              </button>
              <button type="button" className="wp-ms-tool" onClick={newPart}>
                {tx('manuscriptNewPart')}
              </button>
              <span className="wp-ms-spacer" />
              <button
                type="button"
                className="wp-ms-icon"
                title={tx('manuscriptCorkboard')}
                aria-label={tx('manuscriptCorkboard')}
                onClick={() => setBoardOpen(true)}
              >
                <IconGridlines size={16} />
              </button>
              <button
                type="button"
                className="wp-ms-icon"
                title={tx('manuscriptSnapshots')}
                aria-label={tx('manuscriptSnapshots')}
                disabled={!selectedScene()}
                onClick={() => setView('snapshots')}
              >
                <IconClock size={16} />
              </button>
              <button
                type="button"
                className="wp-ms-icon"
                title={tx('manuscriptRemove')}
                aria-label={tx('manuscriptRemove')}
                disabled={!selected}
                onClick={() => selected && remove(selected)}
              >
                <IconTrash size={16} />
              </button>
            </div>
            <ul className="wp-ms-tree" role="tree" aria-label={manifest.title}>
              {renderNodes(manifest.tree, 0)}
            </ul>
            <GoalLine
              total={sumCounts(counts.values()).chars}
              target={manifest.target}
              lang={lang}
              editing={goalEditing}
              onEdit={setGoalEditing}
              onCommit={(target) => {
                setGoalEditing(false)
                void change(async (m) => (store ? setManuscriptTarget(store, m, target) : m))
              }}
            />
          </>
        )}
      </aside>
      {boardOpen && manifest && store && (
        <Corkboard
          manifest={manifest}
          counts={counts}
          lang={lang}
          activeId={activeScene()?.id ?? null}
          onOpen={(scene) => {
            setBoardOpen(false)
            setSelected(scene.id)
            if (!isOpenChapter(scene)) void onOpenChapter(scene.file)
          }}
          onSynopsis={(id, text) => void change((m) => setSynopsis(store, m, id, text))}
          onTarget={(id, target) => void change((m) => setChapterTarget(store, m, id, target))}
          onClose={() => setBoardOpen(false)}
        />
      )}
      <PaneResizer
        width={clampOutlineWidth(props.width ?? PANE_DEFAULT_WIDTH)}
        onResize={onResize}
      />
    </>
  )
}

function firstChapter(tree: readonly TreeNode[]): Extract<TreeNode, { kind: 'scene' }> | undefined {
  for (const node of tree) {
    if (node.kind === 'scene') return node
    const inner = firstChapter(node.children)
    if (inner) return inner
  }
  return undefined
}

function RenameInput({
  initial,
  onDone,
  onCancel,
}: {
  initial: string
  onDone: (title: string) => void
  onCancel: () => void
}): ReactElement {
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  const finish = (commit: boolean) => {
    if (done.current) return
    done.current = true
    if (commit) onDone(value)
    else onCancel()
  }
  return (
    <input
      className="wp-ms-rename"
      autoFocus
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        // Korean IME: Enter that ends a composition is not a commit
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter') finish(true)
        else if (e.key === 'Escape') finish(false)
      }}
      onBlur={() => finish(true)}
    />
  )
}

function PaneResizer({
  width,
  onResize,
}: {
  width: number
  onResize: (w: number) => void
}): ReactElement {
  const tx = useManuscriptText()
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ x: number; width: number } | null>(null)
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    drag.current = { x: e.clientX, width }
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current) onResize(clampOutlineWidth(drag.current.width + e.clientX - drag.current.x))
  }
  const up = () => {
    drag.current = null
    setDragging(false)
  }
  return (
    <div
      className={`md-outline-resizer${dragging ? ' dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={tx('manuscript')}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    />
  )
}

function scenesOf(tree: readonly TreeNode[]): SceneNode[] {
  return tree.flatMap((n) => (n.kind === 'scene' ? [n] : scenesOf(n.children)))
}

/** the manuscript's total and its goal; the goal is edited in place */
function GoalLine({
  total,
  target,
  lang,
  editing,
  onEdit,
  onCommit,
}: {
  total: number
  target: number | undefined
  lang: string
  editing: boolean
  onEdit: (on: boolean) => void
  onCommit: (target: number | null) => void
}): ReactElement {
  const tx = useManuscriptText()
  const number = (n: number) => n.toLocaleString(lang)
  const [text, setText] = useState(target ? String(target) : '')
  useEffect(() => setText(target ? String(target) : ''), [target, editing])
  const label = target
    ? tx('manuscriptTotalGoal', {
        n: number(total),
        target: number(target),
        pct: Math.min(100, Math.floor((total / target) * 100)),
      })
    : tx('manuscriptTotal', { n: number(total) })
  return (
    <div className="wp-ms-goal">
      {editing ? (
        <input
          className="wp-ms-input"
          autoFocus
          inputMode="numeric"
          aria-label={tx('manuscriptGoalPlaceholder')}
          placeholder={tx('manuscriptGoalPlaceholder')}
          value={text}
          onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter') onCommit(text ? Number(text) : null)
            else if (e.key === 'Escape') onEdit(false)
          }}
          onBlur={() => onCommit(text ? Number(text) : null)}
        />
      ) : (
        <>
          <span className="wp-ms-goal-text">{label}</span>
          <button type="button" className="wp-ms-tool" onClick={() => onEdit(true)}>
            {tx('manuscriptSetGoal')}
          </button>
        </>
      )}
    </div>
  )
}
