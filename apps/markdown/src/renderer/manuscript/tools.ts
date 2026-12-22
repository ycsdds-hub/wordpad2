/**
 * wordpad2: corkboard, snapshots and goals over a manuscript folder. Synopses
 * and targets live in wordpad.json; snapshots in snapshots/<chapter id>.json,
 * the same files the old wordpad app writes.
 */
import {
  MANIFEST_FILE,
  addSnapshot,
  allScenes,
  countText,
  parseSnapshots,
  projectReducer,
  removeSnapshot,
  serializeManifest,
  serializeSnapshots,
  snapshotPath,
  type Count,
  type Manifest,
  type NodeId,
  type ProjectStore,
  type SceneNode,
  type PageSetup,
  type Snapshot,
} from '@wordpad2/manuscript'

/**
 * The text a reader sees in a chapter's markdown: marks, images, HTML tags,
 * link targets, tracked deletions and empty-paragraph `&nbsp;` lines dropped. Used for counts.
 */
export function plainText(markdown: string): string {
  return markdown
    .replace(/<del>.*?<\/del>/gis, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, '')
    .replace(/(\*\*|__|\*|_|~~|==|`)/g, '')
    .split('\n')
    .map((line) => line.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** each chapter's character count, read from its file (a missing file counts as empty) */
export async function chapterCounts(
  store: ProjectStore,
  manifest: Manifest,
): Promise<Map<NodeId, Count>> {
  const scenes = allScenes(manifest.tree)
  const texts = await Promise.all(scenes.map((s) => store.read(s.file).catch(() => null)))
  return new Map(scenes.map((s, i) => [s.id, countText(plainText(texts[i] ?? ''))]))
}

async function saveManifest(store: ProjectStore, manifest: Manifest): Promise<Manifest> {
  await store.write(MANIFEST_FILE, serializeManifest(manifest))
  return manifest
}

export function setSynopsis(
  store: ProjectStore,
  manifest: Manifest,
  id: NodeId,
  synopsis: string,
): Promise<Manifest> {
  return saveManifest(
    store,
    projectReducer(manifest, { kind: 'setSynopsis', id, synopsis: synopsis.trim() }),
  )
}

const cleanTarget = (target: number | null): number | null =>
  target !== null && Number.isFinite(target) && target > 0 ? Math.round(target) : null

export function setChapterTarget(
  store: ProjectStore,
  manifest: Manifest,
  id: NodeId,
  target: number | null,
): Promise<Manifest> {
  return saveManifest(
    store,
    projectReducer(manifest, { kind: 'setTarget', id, target: cleanTarget(target) }),
  )
}

/** how the manuscript is exported */
export const setPageSetup = (store: ProjectStore, manifest: Manifest, pageSetup: PageSetup) =>
  saveManifest(store, projectReducer(manifest, { kind: 'setPageSetup', pageSetup }))

export function setManuscriptTarget(
  store: ProjectStore,
  manifest: Manifest,
  target: number | null,
): Promise<Manifest> {
  return saveManifest(
    store,
    projectReducer(manifest, { kind: 'setTarget', id: null, target: cleanTarget(target) }),
  )
}

/** the chapter's snapshots, newest first; throws on a broken file so it is never overwritten */
export async function loadSnapshots(store: ProjectStore, scene: SceneNode): Promise<Snapshot[]> {
  const parsed = parseSnapshots(await store.read(snapshotPath(scene.id)))
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.items
}

async function saveSnapshots(
  store: ProjectStore,
  scene: SceneNode,
  items: Snapshot[],
): Promise<Snapshot[]> {
  await store.write(snapshotPath(scene.id), serializeSnapshots(items))
  return items
}

const newSnapshotId = (): string => crypto.randomUUID().replace(/-/g, '').slice(0, 12)

/** keep the chapter file's text as it is on disk now */
export async function takeSnapshot(
  store: ProjectStore,
  scene: SceneNode,
  name: string,
  auto = false,
): Promise<Snapshot[]> {
  const items = await loadSnapshots(store, scene)
  const text = (await store.read(scene.file)) ?? ''
  const snapshot: Snapshot = {
    id: newSnapshotId(),
    at: new Date().toISOString(),
    name: name.trim(),
    text,
    ...(auto ? { auto: true } : {}),
  }
  return saveSnapshots(store, scene, addSnapshot(items, snapshot))
}

export async function deleteSnapshot(
  store: ProjectStore,
  scene: SceneNode,
  id: string,
): Promise<Snapshot[]> {
  return saveSnapshots(store, scene, removeSnapshot(await loadSnapshots(store, scene), id))
}

/**
 * Put a snapshot's text back into the chapter file. The text it replaces is
 * kept first as an automatic snapshot, so a restore can itself be undone.
 */
export async function restoreSnapshot(
  store: ProjectStore,
  scene: SceneNode,
  snapshot: Snapshot,
): Promise<Snapshot[]> {
  const items = await takeSnapshot(store, scene, '', true)
  await store.write(scene.file, snapshot.text)
  return items
}
