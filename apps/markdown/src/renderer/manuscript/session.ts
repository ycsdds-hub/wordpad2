/**
 * wordpad2: the screen side of a manuscript folder. Each change to the outline
 * is written to wordpad.json at once; a removal saves the outline first and
 * only then deletes the chapter files, so a crash in between never leaves the
 * outline pointing at a missing file (the old wordpad app's order).
 */
import {
  MANIFEST_FILE,
  findNode,
  newNodeId,
  newSceneNode,
  nextTitle,
  openOrCreateProject,
  projectReducer,
  scenesUnder,
  serializeManifest,
  snapshotPath,
  type DropTarget,
  type FolderNode,
  type Manifest,
  type NodeId,
  type OpenResult,
  type ProjectStore,
  type SceneNode,
  type TreeNode,
} from '@wordpad2/manuscript'
import type { ManuscriptBridge } from '../../shared/manuscript-ipc'

export function storeFromBridge(bridge: ManuscriptBridge, label: string): ProjectStore {
  return {
    label,
    read: (path) => bridge.read(path),
    write: (path, text) => bridge.write(path, text),
    remove: (path) => bridge.remove(path),
    readBytes: (path) => bridge.readBytes(path),
    writeBytes: (path, bytes) => bridge.writeBytes(path, bytes),
  }
}

/** open the folder's wordpad.json, or start an empty folder as a new manuscript */
export function openManuscript(store: ProjectStore): Promise<OpenResult> {
  return openOrCreateProject(store, store.label)
}

async function saveManifest(store: ProjectStore, manifest: Manifest): Promise<Manifest> {
  await store.write(MANIFEST_FILE, serializeManifest(manifest))
  return manifest
}

/**
 * Where a new chapter goes: after a selected chapter, at the end of a selected
 * part, else at the end of the last part (or the top level when there is none).
 */
function chapterTarget(manifest: Manifest, at: NodeId | null): DropTarget | undefined {
  const node = at ? findNode(manifest.tree, at) : undefined
  if (node?.kind === 'scene') return { kind: 'after', id: node.id }
  if (node?.kind === 'folder') return { kind: 'inside', id: node.id }
  const lastPart = [...manifest.tree].reverse().find((n) => n.kind === 'folder')
  return lastPart ? { kind: 'inside', id: lastPart.id } : undefined
}

export async function addChapter(
  store: ProjectStore,
  manifest: Manifest,
  at: NodeId | null,
): Promise<{ manifest: Manifest; scene: SceneNode }> {
  const scene = newSceneNode(nextTitle(manifest.tree, 'scene'))
  // the file first: the outline never names a chapter whose file was not made
  await store.write(scene.file, '')
  const next = projectReducer(manifest, {
    kind: 'add',
    node: scene,
    target: chapterTarget(manifest, at),
  })
  return { manifest: await saveManifest(store, next), scene }
}

export async function addPart(store: ProjectStore, manifest: Manifest): Promise<Manifest> {
  const part: FolderNode = {
    kind: 'folder',
    id: newNodeId(),
    title: nextTitle(manifest.tree, 'folder'),
    children: [],
  }
  return saveManifest(store, projectReducer(manifest, { kind: 'add', node: part }))
}

/** a part made of whole chapters (a Word file), at the end of the outline */
export async function addPartWith(
  store: ProjectStore,
  manifest: Manifest,
  title: string,
  chapters: readonly { title: string; markdown: string }[],
): Promise<{ manifest: Manifest; first: SceneNode | undefined }> {
  const scenes: SceneNode[] = []
  try {
    // the files first: the outline never names a chapter whose file was not made
    for (const chapter of chapters) {
      const scene = newSceneNode(chapter.title)
      scenes.push(scene)
      await store.write(scene.file, chapter.markdown)
    }
    const part: FolderNode = { kind: 'folder', id: newNodeId(), title, children: scenes }
    const next = projectReducer(manifest, { kind: 'add', node: part })
    return { manifest: await saveManifest(store, next), first: scenes[0] }
  } catch (error) {
    await Promise.allSettled(scenes.map((scene) => store.remove(scene.file)))
    throw error
  }
}

export async function renameItem(
  store: ProjectStore,
  manifest: Manifest,
  id: NodeId,
  title: string,
): Promise<Manifest> {
  const clean = title.trim()
  const node = findNode(manifest.tree, id)
  if (!clean || !node || node.title === clean) return manifest
  return saveManifest(store, projectReducer(manifest, { kind: 'rename', id, title: clean }))
}

/** the chapters a removal takes with it (for the confirmation question) */
export function chaptersUnder(manifest: Manifest, id: NodeId): SceneNode[] {
  const node = findNode(manifest.tree, id)
  return node ? scenesUnder(node) : []
}

export async function removeItem(
  store: ProjectStore,
  manifest: Manifest,
  id: NodeId,
): Promise<{ manifest: Manifest; removed: SceneNode[]; failed: string[] }> {
  const node = findNode(manifest.tree, id)
  if (!node) return { manifest, removed: [], failed: [] }
  const removed = scenesUnder(node)
  // throws when the outline cannot be written: then no file is touched
  const next = await saveManifest(store, projectReducer(manifest, { kind: 'remove', id }))
  const paths = removed.flatMap((s) => [s.file, snapshotPath(s.id)])
  const results = await Promise.allSettled(paths.map((path) => store.remove(path)))
  const failed = paths.filter((_, i) => results[i]?.status === 'rejected')
  return { manifest: next, removed, failed }
}

/** move a part or chapter; an impossible move (into itself, onto a chapter) changes nothing */
export async function moveItem(
  store: ProjectStore,
  manifest: Manifest,
  id: NodeId,
  target: DropTarget,
): Promise<Manifest> {
  const next = projectReducer(manifest, { kind: 'move', id, target })
  if (JSON.stringify(next.tree) === JSON.stringify(manifest.tree)) return manifest
  return saveManifest(store, next)
}

/**
 * Where Alt+Up / Alt+Down sends an item: past its neighbour among its
 * siblings; a chapter at the edge of its part moves into the neighbouring
 * part (its end going up, its start going down). Null when it cannot move.
 */
export function stepTarget(
  tree: readonly TreeNode[],
  id: NodeId,
  direction: 'up' | 'down',
): DropTarget | null {
  const walk = (
    nodes: readonly TreeNode[],
    parent: FolderNode | null,
  ): DropTarget | null | undefined => {
    const index = nodes.findIndex((n) => n.id === id)
    if (index >= 0) {
      const neighbour = nodes[direction === 'up' ? index - 1 : index + 1]
      const node = nodes[index]!
      if (neighbour) {
        if (node.kind === 'scene' && neighbour.kind === 'folder') {
          if (direction === 'up') return { kind: 'inside', id: neighbour.id }
          const first = neighbour.children[0]
          return first ? { kind: 'before', id: first.id } : { kind: 'inside', id: neighbour.id }
        }
        return { kind: direction === 'up' ? 'before' : 'after', id: neighbour.id }
      }
      // at the edge of a part: step out past the part
      if (parent) return { kind: direction === 'up' ? 'before' : 'after', id: parent.id }
      return null
    }
    for (const n of nodes) {
      if (n.kind !== 'folder') continue
      const found = walk(n.children, n)
      if (found !== undefined) return found
    }
    return undefined
  }
  return walk(tree, null) ?? null
}

/**
 * Runs manifest changes one after another, each on the result of the one
 * before: two quick changes (a new chapter, then a new part) both land instead
 * of the later one writing over the earlier from the same old manifest.
 */
export function manifestQueue(
  get: () => Manifest | null,
  set: (m: Manifest) => void,
  onError: (error: unknown) => void,
): (run: (m: Manifest) => Promise<Manifest>) => Promise<boolean> {
  let tail: Promise<unknown> = Promise.resolve()
  return (run) => {
    const step = tail.then(async () => {
      const current = get()
      if (!current) return false
      try {
        set(await run(current))
        return true
      } catch (error) {
        onError(error)
        return false
      }
    })
    tail = step
    return step
  }
}
