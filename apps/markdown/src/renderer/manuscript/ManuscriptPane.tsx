/**
 * wordpad2: the manuscript pane (Scrivener-style binder). Shows the parts and
 * chapters of an open manuscript folder; clicking a chapter opens its .md file
 * in this tab through the editor's normal open and save path. Without an open
 * manuscript it offers the folder dialog and the recent manuscripts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent, KeyboardEvent, PointerEvent, ReactElement } from 'react'
import type { Editor } from '@tiptap/core'
import {
  readSnippets,
  findNode,
  sumCounts,
  type DropTarget,
  type Count,
  type Manifest,
  type NodeId,
  type SceneNode,
  type TreeNode,
} from '@wordpad2/manuscript'
import type {
  ManuscriptBridge,
  ManuscriptFolder,
  ManuscriptResume,
} from '../../shared/manuscript-ipc'
import { clampOutlineWidth } from '../components/OutlinePane'
import {
  IconCaret,
  IconClock,
  IconClose,
  IconDoc,
  IconGridlines,
  IconPencil,
  IconReplace,
  IconSearch,
  IconTrash,
} from '../../../../docs/src/renderer/components/icons'
import {
  addChapter,
  addPart,
  addPartWith,
  manifestQueue,
  chaptersUnder,
  moveItem,
  openManuscript,
  removeItem,
  renameItem,
  stepTarget,
  storeFromBridge,
} from './session'
import { useManuscriptText } from './strings'
import { useI18n } from '../i18n/locale'
import { Corkboard } from './Corkboard'
import { ExportDialog } from './ExportDialog'
import { readDocx, writeChapters } from './importDocx'
import { SearchView } from './SearchView'
import { SnapshotView } from './SnapshotView'
import {
  chapterCounts,
  setChapterTarget,
  setManuscriptTarget,
  setSynopsis,
  setPageSetup,
} from './tools'
import './manuscript.css'
import { WritingToolsDialog } from './WritingToolsDialog'
import { snippetSource } from './writingKeys'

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
  /** hidden, not unmounted: the open manuscript stays while the pane is away */
  hidden: boolean
  /** the editor has loaded its first document (a chapter may replace it now) */
  ready: boolean
  /** the manuscript to bring back at launch */
  resume: ManuscriptResume | null
  onResumed: () => void
  /** the file open in this tab, to mark its chapter */
  filePath: string | null
  /** save the current document if needed, then load the chapter; false = stay */
  onOpenChapter: (rel: string, title: string) => Promise<boolean>
  /** the open chapter was renamed: show the new title on the tab */
  onChapterRenamed: (title: string) => void
  /** the open chapter is about to be deleted: drop it from the tab unsaved */
  onReleaseChapter: () => Promise<void>
  /** whether the tab has unsaved edits (counts refresh after each save) */
  dirty: boolean
  /** write the open document's unsaved edits; false = could not */
  onSaveNow: () => Promise<boolean>
  onClose: () => void
  /** wordpad2 fork: put a new drawing in the open chapter (only while one is open) */
  onNewDrawing?: () => void
  /** the editor, while the tab shows a chapter in it */
  editor: Editor | null
  /** tracked changes, while the tab shows a chapter */
  tracking?: { on: boolean; toggle: () => void } | undefined
  width?: number
  onResize: (width: number) => void
}

/** a page's way into the tray, drawn like the docs icons beside it */
const IconImport = () => (
  <svg
    width={16}
    height={16}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d="M8 2.5v7M5.2 6.9 8 9.7l2.8-2.8M2.8 9.5v3.2h10.4V9.5" />
  </svg>
)

export function ManuscriptPane(props: ManuscriptPaneProps): ReactElement {
  const { bridge, filePath, onOpenChapter, onReleaseChapter, onClose, onResize } = props
  const tx = useManuscriptText()
  const { lang } = useI18n()
  const [view, setView] = useState<'tree' | 'snapshots' | 'search'>('tree')
  const [boardOpen, setBoardOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [counts, setCounts] = useState<ReadonlyMap<NodeId, Count>>(new Map())
  const [goalEditing, setGoalEditing] = useState(false)
  /** closed chapters written by a replace */
  const [filesWritten, setFilesWritten] = useState(0)
  const [folder, setFolder] = useState<ManuscriptFolder | null>(null)
  const [manifest, setManifest] = useState<Manifest | null>(null)
  const [recent, setRecent] = useState<string[]>([])
  const [selected, setSelected] = useState<NodeId | null>(null)
  const [collapsed, setCollapsed] = useState<ReadonlySet<NodeId>>(new Set())
  const [renaming, setRenaming] = useState<NodeId | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** what an import is doing or did: no error, and gone at the next outline change */
  const [told, setTold] = useState<string | null>(null)
  const manifestRef = useRef<Manifest | null>(null)
  manifestRef.current = manifest
  // one store per open folder: views that load from it key their effects on it
  const store = useMemo(
    () => (folder ? storeFromBridge(bridge, folder.label) : null),
    [bridge, folder],
  )

  // Tab in the chapter looks here; an unreadable tools.json is told in its own window
  useEffect(() => {
    let live = true
    snippetSource.current = []
    if (store)
      readSnippets(store).then(
        (list) => live && (snippetSource.current = list),
        (error: unknown) => console.error('[wordpad2] tools.json:', error),
      )
    return () => {
      live = false
    }
  }, [store])

  // Ctrl+Shift+F: find in all chapters
  const canSearch = store !== null && !props.hidden
  useEffect(() => {
    if (!canSearch) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!e.ctrlKey || !e.shiftKey || e.altKey || e.code !== 'KeyF') return
      e.preventDefault()
      e.stopPropagation()
      setView('search')
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [canSearch])

  // chapter counts: again whenever the outline changes or the open chapter is saved
  useEffect(() => {
    if (!store || !manifest || props.dirty) return
    let live = true
    void chapterCounts(store, manifest).then((next) => live && setCounts(next))
    return () => {
      live = false
    }
  }, [store, manifest, props.dirty, filesWritten])

  useEffect(() => {
    if (folder) return
    let live = true
    void bridge.recent().then((list) => live && setRecent(list))
    return () => {
      live = false
    }
  }, [bridge, folder])

  const load = useCallback(
    async (
      picked: ManuscriptFolder | null,
      /** 'first' = a fresh open; null = open no chapter; else that chapter */
      chapter: 'first' | null | { file: string; title?: string } = 'first',
    ) => {
      if (!picked) return
      const opened = await openManuscript(storeFromBridge(bridge, picked.label))
      if (!opened.ok) {
        setNotice(tx('manuscriptOpenFailed', { error: opened.error }))
        return
      }
      setNotice(null)
      setTold(null)
      setFolder(picked)
      setManifest(opened.manifest)
      setCollapsed(new Set())
      void bridge.session({})
      // a fresh open shows the first chapter, as the old wordpad app does; a launch
      // brings back the chapter open last (when it is still in the outline)
      const all = scenesOf(opened.manifest.tree)
      const wanted =
        chapter === null
          ? undefined
          : chapter === 'first'
            ? all[0]
            : (all.find((s) => s.file === chapter.file) ?? all[0])
      setSelected(wanted?.id ?? null)
      if (wanted) await onOpenChapter(wanted.file, wanted.title)
    },
    [bridge, onOpenChapter, tx],
  )

  const pick = () => void bridge.pick().then((picked) => load(picked))

  // launch: the manuscript open at the last quit, its chapter unless it was saved and left
  const { resume, onResumed, ready } = props
  useEffect(() => {
    if (!resume || !ready) return
    onResumed()
    void load(resume.folder, resume.startNew || !resume.chapter ? null : { file: resume.chapter })
  }, [resume, ready, onResumed, load])
  const reopen = (root: string) =>
    void bridge.openRecent(root).then((picked) => {
      if (!picked) setNotice(tx('manuscriptMissingFolder'))
      return load(picked)
    })

  /** run an outline change, keeping the last good outline on failure */
  // one change at a time, each on the result of the one before (two quick clicks both land)
  const txRef = useRef(tx)
  txRef.current = tx
  const [change] = useState(() =>
    manifestQueue(
      () => manifestRef.current,
      (next) => {
        manifestRef.current = next
        setManifest(next)
        setNotice(null)
        setTold(null)
      },
      (error) => setNotice(txRef.current('manuscriptSaveFailed', { error: String(error) })),
    ),
  )

  const newChapter = () => {
    let made: SceneNode | null = null
    void change(async (m) => {
      if (!store) return m
      const { manifest: next, scene } = await addChapter(store, m, selected)
      made = scene
      setSelected(scene.id)
      return next
    }).then(() => {
      // opened once its outline is saved, outside the queue (opening may save the chapter left)
      const scene = made as SceneNode | null
      if (scene) void onOpenChapter(scene.file, scene.title)
    })
  }
  // a Word file becomes a new part at the end; its first chapter opens
  const wordInput = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)
  const importWord = async (file: File) => {
    if (!store) return
    setImporting(true)
    setNotice(null)
    setTold(tx('manuscriptImporting'))
    try {
      const title = file.name.replace(/\.docx$/i, '').trim() || file.name
      const read = await readDocx(new Uint8Array(await file.arrayBuffer()), title)
      const chapters = await writeChapters(store, read)
      let first: SceneNode | undefined
      let saved = false
      await change(async (m) => {
        const added = await addPartWith(store, m, title, chapters)
        first = added.first
        saved = true
        return added.manifest
      })
      if (!saved) return setTold(null) // the queue has told why
      if (first) {
        setSelected(first.id)
        await onOpenChapter(first.file, first.title)
      }
      const { pictures, objects, comments } = read.lost
      setTold(
        [
          tx('manuscriptImported', { title, n: chapters.length }),
          pictures && tx('manuscriptImportLostPictures', { n: pictures }),
          objects && tx('manuscriptImportLostObjects', { n: objects }),
          comments && tx('manuscriptImportLostComments', { n: comments }),
          read.revisions && tx('manuscriptImportRevisions'),
        ]
          .filter(Boolean)
          .join(' '),
      )
    } catch (error) {
      setTold(null)
      setNotice(tx('manuscriptImportFailed', { error: String(error).slice(0, 200) }))
    } finally {
      setImporting(false)
    }
  }
  const newPart = () => void change(async (m) => (store ? addPart(store, m) : m))
  const rename = (id: NodeId, title: string) => {
    setRenaming(null)
    const node = manifest ? findNode(manifest.tree, id) : undefined
    if (node?.kind === 'scene' && isOpenChapter(node) && title.trim())
      props.onChapterRenamed(title.trim())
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
    let failed: string[] = []
    void change(async (m) => {
      if (chapters.some((c) => samePath(filePath, chapterPath(folder.root, c.file)))) {
        await onReleaseChapter()
      }
      const result = await removeItem(store, m, id)
      failed = result.failed
      setSelected(null)
      return result.manifest
    }).then(() => {
      // after the change, which clears the notice
      if (failed.length) setNotice(tx('manuscriptRemoveFailed', { files: failed.join(', ') }))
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

  // the chapter on screen is what reopens at the next launch
  const shown = activeScene()
  useEffect(() => {
    if (shown) void bridge.session({ chapter: shown.file, title: shown.title })
  }, [bridge, shown?.file, shown?.title]) // eslint-disable-line react-hooks/exhaustive-deps

  const closeManuscript = () => {
    // nothing to reopen at the next launch
    void bridge.session(null)
    setView('tree')
    setBoardOpen(false)
    setFolder(null)
    setManifest(null)
    setSelected(null)
    setNotice(null)
  }

  const move = (id: NodeId, target: DropTarget) =>
    void change(async (m) => (store ? moveItem(store, m, id, target) : m))

  // drag and drop: the upper or lower part of a row drops before or after it,
  // the middle of a part's row drops inside the part
  const [dragging, setDragging] = useState<NodeId | null>(null)
  const [dropAt, setDropAt] = useState<DropTarget | null>(null)
  const dropTargetFor = (e: DragEvent<HTMLElement>, node: TreeNode): DropTarget => {
    const box = e.currentTarget.getBoundingClientRect()
    const y = (e.clientY - box.top) / Math.max(1, box.height)
    if (node.kind === 'folder' && y > 0.25 && y < 0.75) return { kind: 'inside', id: node.id }
    return { kind: y < 0.5 ? 'before' : 'after', id: node.id }
  }

  const onRowKey = (e: KeyboardEvent<HTMLElement>, node: TreeNode) => {
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && manifest) {
      e.preventDefault()
      const target = stepTarget(manifest.tree, node.id, e.key === 'ArrowUp' ? 'up' : 'down')
      if (target) move(node.id, target)
      return
    }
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
            className={`wp-ms-row${selected === node.id ? ' selected' : ''}${isActive ? ' active' : ''}${
              dropAt?.id === node.id ? ` drop-${dropAt.kind}` : ''
            }`}
            style={{ paddingLeft: 8 + depth * 16 }}
            draggable={renaming !== node.id}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', node.title)
              setDragging(node.id)
            }}
            onDragOver={(e) => {
              if (!dragging || dragging === node.id) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              const target = dropTargetFor(e, node)
              if (dropAt?.id !== target.id || dropAt.kind !== target.kind) setDropAt(target)
            }}
            onDragLeave={() => setDropAt((at) => (at?.id === node.id ? null : at))}
            onDrop={(e) => {
              e.preventDefault()
              if (dragging && dragging !== node.id) move(dragging, dropTargetFor(e, node))
              setDragging(null)
              setDropAt(null)
            }}
            onDragEnd={() => {
              setDragging(null)
              setDropAt(null)
            }}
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
                  if (node.kind === 'scene' && !isActive) void onOpenChapter(node.file, node.title)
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
        hidden={props.hidden}
        style={{
          width: clampOutlineWidth(props.width ?? PANE_DEFAULT_WIDTH),
          ...(props.hidden ? { display: 'none' } : {}),
        }}
      >
        <div className="wp-ms-head">
          <span className="md-outline-title wp-ms-title" title={folder?.root}>
            {manifest?.title ?? tx('manuscript')}
          </span>
          {store && (
            <button
              type="button"
              className="wp-ms-icon"
              title={`${tx('manuscriptFindAll')} (Ctrl+Shift+F)`}
              aria-label={tx('manuscriptFindAll')}
              onClick={() => setView('search')}
            >
              <IconSearch size={16} />
            </button>
          )}
          {store && (
            <button
              type="button"
              className="wp-ms-icon"
              title={tx('manuscriptWritingTools')}
              aria-label={tx('manuscriptWritingTools')}
              onClick={() => setToolsOpen(true)}
            >
              <IconReplace size={16} />
            </button>
          )}
          {store && manifest && (
            <>
              <button
                type="button"
                className="wp-ms-icon"
                title={tx('manuscriptImport')}
                aria-label={tx('manuscriptImport')}
                disabled={importing}
                onClick={() => wordInput.current?.click()}
              >
                <IconImport />
              </button>
              <input
                ref={wordInput}
                type="file"
                accept=".docx"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = '' // the same file can be picked again
                  if (file) void importWord(file)
                }}
              />
            </>
          )}
          {store && manifest && (
            <button
              type="button"
              className="wp-ms-icon"
              title={tx('manuscriptExport')}
              aria-label={tx('manuscriptExport')}
              onClick={() => setExportOpen(true)}
            >
              <IconDoc size={16} />
            </button>
          )}
          {props.tracking && (
            <button
              type="button"
              className="wp-ms-icon"
              title={`${tx('manuscriptTrackChanges')} (Ctrl+Shift+E)`}
              aria-label={tx('manuscriptTrackChanges')}
              aria-pressed={props.tracking.on}
              onClick={props.tracking.toggle}
            >
              <IconPencil size={16} />
            </button>
          )}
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
        {told && folder && !notice && (
          <div className="wp-ms-notice told" role="status">
            {told}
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
        ) : view === 'search' && store ? (
          <SearchView
            store={store}
            scenes={scenesOf(manifest.tree)}
            isOpen={isOpenChapter}
            editor={props.editor}
            onJump={(scene) => {
              setSelected(scene.id)
              return onOpenChapter(scene.file, scene.title)
            }}
            onChanged={() => setFilesWritten((n) => n + 1)}
            onBack={() => setView('tree')}
          />
        ) : view === 'snapshots' && store && selectedScene() ? (
          <SnapshotView
            store={store}
            scene={selectedScene()!}
            lang={lang}
            saveNow={async () => (isOpenChapter(selectedScene()!) ? props.onSaveNow() : true)}
            reload={async () => {
              const scene = selectedScene()!
              if (isOpenChapter(scene)) await onOpenChapter(scene.file, scene.title)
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
              {props.onNewDrawing ? (
                <button type="button" className="wp-ms-tool" onClick={props.onNewDrawing}>
                  ✎ {tx('manuscriptNewDrawing')}
                </button>
              ) : null}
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
      {toolsOpen && store && (
        <WritingToolsDialog store={store} onClose={() => setToolsOpen(false)} />
      )}
      {exportOpen && store && manifest && (
        <ExportDialog
          store={store}
          manifest={manifest}
          saveOpenChapter={async () => (activeScene() ? props.onSaveNow() : true)}
          onPageSetup={(page) => change((m) => setPageSetup(store, m, page))}
          onClose={() => setExportOpen(false)}
        />
      )}
      {boardOpen && !props.hidden && manifest && store && (
        <Corkboard
          manifest={manifest}
          counts={counts}
          lang={lang}
          activeId={activeScene()?.id ?? null}
          onOpen={(scene) => {
            setBoardOpen(false)
            setSelected(scene.id)
            if (!isOpenChapter(scene)) void onOpenChapter(scene.file, scene.title)
          }}
          onSynopsis={(id, text) => void change((m) => setSynopsis(store, m, id, text))}
          onTarget={(id, target) => void change((m) => setChapterTarget(store, m, id, target))}
          onClose={() => setBoardOpen(false)}
        />
      )}
      {!props.hidden && (
        <PaneResizer
          width={clampOutlineWidth(props.width ?? PANE_DEFAULT_WIDTH)}
          onResize={onResize}
        />
      )}
    </>
  )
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
