import type { Manifest } from './manifest'
import type { PageSetup } from './pageSetup'
import {
  addNode,
  moveNode,
  removeNode,
  renameNode,
  updateScene,
  type DropTarget,
  type NodeId,
  type SceneNode,
  type TreeNode,
} from './tree'

export type ProjectAction =
  | { kind: 'rename'; id: NodeId; title: string }
  | { kind: 'move'; id: NodeId; target: DropTarget }
  | { kind: 'add'; node: TreeNode; target?: DropTarget }
  | { kind: 'remove'; id: NodeId }
  | { kind: 'setSynopsis'; id: NodeId; synopsis: string }
  /** id가 null이면 원고 전체 목표, target이 null이면 목표 지움 */
  | { kind: 'setTarget'; id: NodeId | null; target: number | null }
  /** 내보내기 쪽 설정 */
  | { kind: 'setPageSetup'; pageSetup: PageSetup }

// 값이 없으면 필드를 아예 빼서 wordpad.json에 빈 값이 남지 않게 한다.
const setSynopsis = ({ synopsis: _old, ...s }: SceneNode, synopsis: string): SceneNode =>
  synopsis ? { ...s, synopsis } : s
const setSceneTarget = ({ target: _old, ...s }: SceneNode, target: number | null): SceneNode =>
  target ? { ...s, target } : s
const setManifestTarget = ({ target: _old, ...m }: Manifest, target: number | null): Manifest =>
  target ? { ...m, target } : m

export function projectReducer(m: Manifest, a: ProjectAction): Manifest {
  switch (a.kind) {
    case 'rename':
      return { ...m, tree: renameNode(m.tree, a.id, a.title) }
    case 'move':
      return { ...m, tree: moveNode(m.tree, a.id, a.target) }
    case 'add':
      return { ...m, tree: addNode(m.tree, a.node, a.target) }
    case 'remove':
      return { ...m, tree: removeNode(m.tree, a.id).tree }
    case 'setSynopsis':
      return { ...m, tree: updateScene(m.tree, a.id, (s) => setSynopsis(s, a.synopsis)) }
    case 'setTarget':
      return a.id === null
        ? setManifestTarget(m, a.target)
        : { ...m, tree: updateScene(m.tree, a.id, (s) => setSceneTarget(s, a.target)) }
    case 'setPageSetup':
      return { ...m, pageSetup: a.pageSetup }
    default: {
      const _exhaustive: never = a
      return _exhaustive
    }
  }
}
