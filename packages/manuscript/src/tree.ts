export type NodeId = string & { readonly __brand: 'NodeId' }
export type RelPath = string & { readonly __brand: 'RelPath' }

export type FolderNode = { kind: 'folder'; id: NodeId; title: string; children: TreeNode[] }
/** synopsis = 코르크보드 카드의 짧은 줄거리, target = 장면 목표 글자 수 (둘 다 선택) */
export type SceneNode = {
  kind: 'scene'
  id: NodeId
  title: string
  file: RelPath
  synopsis?: string
  target?: number
}
export type TreeNode = FolderNode | SceneNode

export type DropTarget =
  { kind: 'before'; id: NodeId } | { kind: 'after'; id: NodeId } | { kind: 'inside'; id: NodeId }

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
export function isNodeId(s: string): s is NodeId {
  return ID_RE.test(s)
}

// scenes/ 아래 .md 파일만. 상위 경로·절대 경로·역슬래시 금지.
const REL_RE = /^scenes\/[^/\\:*?"<>|]+\.md$/
export function isRelPath(s: string): s is RelPath {
  return REL_RE.test(s) && !s.includes('..')
}

export function newNodeId(): NodeId {
  const s = crypto.randomUUID().replace(/-/g, '').slice(0, 12)
  if (!isNodeId(s)) throw new Error('bad generated id')
  return s
}

export function findNode(tree: readonly TreeNode[], id: NodeId): TreeNode | undefined {
  for (const n of tree) {
    if (n.id === id) return n
    if (n.kind === 'folder') {
      const hit = findNode(n.children, id)
      if (hit) return hit
    }
  }
  return undefined
}

export function scenesUnder(node: TreeNode): SceneNode[] {
  return node.kind === 'scene' ? [node] : node.children.flatMap(scenesUnder)
}

/** 모든 노드 id (장면·폴더). 탭에는 둘 다 열 수 있다. */
export function allNodeIds(tree: readonly TreeNode[]): Set<NodeId> {
  const out = new Set<NodeId>()
  const walk = (ns: readonly TreeNode[]) => {
    for (const n of ns) {
      out.add(n.id)
      if (n.kind === 'folder') walk(n.children)
    }
  }
  walk(tree)
  return out
}

export function allScenes(tree: readonly TreeNode[]): SceneNode[] {
  return tree.flatMap(scenesUnder)
}

/** 트리에서 노드를 떼어 낸다. 없으면 removed가 undefined. */
export function removeNode(
  tree: readonly TreeNode[],
  id: NodeId,
): { tree: TreeNode[]; removed: TreeNode | undefined } {
  let removed: TreeNode | undefined
  const walk = (nodes: readonly TreeNode[]): TreeNode[] => {
    const out: TreeNode[] = []
    for (const n of nodes) {
      if (n.id === id) {
        removed = n
        continue
      }
      out.push(n.kind === 'folder' ? { ...n, children: walk(n.children) } : n)
    }
    return out
  }
  const next = walk(tree)
  return { tree: removed ? next : [...tree], removed }
}

function insertAt(
  tree: readonly TreeNode[],
  node: TreeNode,
  target: DropTarget,
): TreeNode[] | undefined {
  let done = false
  const walk = (nodes: readonly TreeNode[]): TreeNode[] => {
    const out: TreeNode[] = []
    for (const n of nodes) {
      if (!done && target.kind === 'before' && n.id === target.id) {
        out.push(node)
        done = true
      }
      if (n.kind === 'folder') {
        const children = walk(n.children)
        if (!done && target.kind === 'inside' && n.id === target.id) {
          children.push(node)
          done = true
        }
        out.push({ ...n, children })
      } else {
        out.push(n)
      }
      if (!done && target.kind === 'after' && n.id === target.id) {
        out.push(node)
        done = true
      }
    }
    return out
  }
  const next = walk(tree)
  return done ? next : undefined
}

/** 루트 맨 끝(target 없음) 또는 target 자리에 새 노드를 넣는다. target이 잘못되면 원래 트리. */
export function addNode(
  tree: readonly TreeNode[],
  node: TreeNode,
  target?: DropTarget,
): TreeNode[] {
  if (!target) return [...tree, node]
  return insertAt(tree, node, target) ?? [...tree]
}

/** 노드를 target 자리로 옮긴다. 자기 자신·자기 자손 안으로 옮기기, 없는 대상은 원래 트리를 그대로 돌려준다. */
export function moveNode(tree: readonly TreeNode[], id: NodeId, target: DropTarget): TreeNode[] {
  if (target.id === id) return [...tree]
  const moving = findNode(tree, id)
  if (!moving) return [...tree]
  if (moving.kind === 'folder' && findNode(moving.children, target.id)) return [...tree]
  if (target.kind === 'inside' && findNode(tree, target.id)?.kind !== 'folder') return [...tree]
  const { tree: without } = removeNode(tree, id)
  return insertAt(without, moving, target) ?? [...tree]
}

/** 장면 하나를 고친다 (시놉시스·목표). 없거나 폴더면 그대로. */
export function updateScene(
  tree: readonly TreeNode[],
  id: NodeId,
  f: (s: SceneNode) => SceneNode,
): TreeNode[] {
  return tree.map((n) => {
    if (n.kind === 'folder') return { ...n, children: updateScene(n.children, id, f) }
    return n.id === id ? f(n) : n
  })
}

export function renameNode(tree: readonly TreeNode[], id: NodeId, title: string): TreeNode[] {
  return tree.map((n) => {
    if (n.id === id) return { ...n, title }
    return n.kind === 'folder' ? { ...n, children: renameNode(n.children, id, title) } : n
  })
}

/** 제목으로 사람이 읽을 수 있는 장면 파일 이름을 만든다. 겹치지 않게 id를 붙인다. */
export function sceneFileFor(title: string, id: NodeId): RelPath {
  const slug =
    title
      .trim()
      .replace(/[\\/:*?"<>|#^[\]]/g, '')
      .replace(/\s+/g, '-')
      .replace(/\.+/g, '')
      .slice(0, 40) || '장면'
  // id 전체를 붙인다. 앞 몇 글자만 쓰면 같은 제목("새 장면")끼리 파일이 겹칠 수 있다.
  const path = `scenes/${slug}-${id}.md`
  if (!isRelPath(path)) throw new Error(`bad scene path: ${path}`)
  return path
}

/**
 * 새 장·부의 이름: 원고 전체에서 "N장"(장면) / "N부"(폴더) 중 가장 큰 번호 + 1.
 * 장 번호는 부마다 새로 시작하지 않고 원고 전체로 이어진다 (책의 장 번호처럼).
 */
export function nextTitle(tree: readonly TreeNode[], kind: TreeNode['kind']): string {
  const suffix = kind === 'scene' ? '장' : '부'
  const re = kind === 'scene' ? /^(\d+)장$/ : /^(\d+)부$/
  let max = 0
  const walk = (ns: readonly TreeNode[]) => {
    for (const n of ns) {
      const m = n.kind === kind ? re.exec(n.title.trim()) : null
      if (m) max = Math.max(max, Number(m[1]))
      if (n.kind === 'folder') walk(n.children)
    }
  }
  walk(tree)
  return `${max + 1}${suffix}`
}
