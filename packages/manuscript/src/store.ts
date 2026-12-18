import { MANIFEST_FILE, parseManifest, serializeManifest, type Manifest } from './manifest'
import { newNodeId, sceneFileFor, type SceneNode } from './tree'

/** 프로젝트 폴더 하나에 대한 파일 접근. 경로는 폴더 기준 상대 경로. */
export interface ProjectStore {
  readonly label: string
  read(path: string): Promise<string | null> // 없으면 null
  write(path: string, text: string): Promise<void>
  remove(path: string): Promise<void>
  /** 그림 같은 바이트 파일. 없으면 null */
  readBytes(path: string): Promise<Uint8Array | null>
  writeBytes(path: string, bytes: Uint8Array): Promise<void>
}

export class MemoryStore implements ProjectStore {
  readonly files = new Map<string, string>()
  constructor(readonly label = 'memory') {}
  async read(path: string) {
    return this.files.get(path) ?? null
  }
  async write(path: string, text: string) {
    this.files.set(path, text)
  }
  async remove(path: string) {
    this.files.delete(path)
    this.blobs.delete(path)
  }
  readonly blobs = new Map<string, Uint8Array>()
  async readBytes(path: string) {
    return this.blobs.get(path) ?? null
  }
  async writeBytes(path: string, bytes: Uint8Array) {
    this.blobs.set(path, bytes.slice())
  }
}

export type OpenResult =
  { ok: true; manifest: Manifest; created: boolean } | { ok: false; error: string }

/** wordpad.json을 읽는다. 없으면 예시 장면 하나로 새 프로젝트를 만든다. */
export async function openOrCreateProject(store: ProjectStore, title: string): Promise<OpenResult> {
  const text = await store.read(MANIFEST_FILE)
  if (text !== null) {
    const r = parseManifest(text)
    return r.ok ? { ok: true, manifest: r.manifest, created: false } : r
  }
  const chapter = newNodeId()
  const scene = newSceneNode('1장')
  const manifest: Manifest = {
    format: 'wordpad/1',
    title,
    tree: [{ kind: 'folder', id: chapter, title: '1부', children: [scene] }],
  }
  await store.write(scene.file, '')
  await store.write(MANIFEST_FILE, serializeManifest(manifest))
  return { ok: true, manifest, created: true }
}

export function newSceneNode(title: string): SceneNode {
  const id = newNodeId()
  return { kind: 'scene', id, title, file: sceneFileFor(title, id) }
}
