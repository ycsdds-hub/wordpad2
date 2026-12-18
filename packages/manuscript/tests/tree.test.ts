import { describe, expect, it } from 'vitest'
import {
  addNode,
  allScenes,
  findNode,
  isRelPath,
  moveNode,
  removeNode,
  renameNode,
  sceneFileFor,
  type NodeId,
  type RelPath,
  type TreeNode,
} from '../src/tree'

const id = (s: string) => s as NodeId
const scene = (s: string): TreeNode => ({
  kind: 'scene',
  id: id(s),
  title: s,
  file: `scenes/${s}.md` as RelPath,
})
const folder = (s: string, children: TreeNode[]): TreeNode => ({
  kind: 'folder',
  id: id(s),
  title: s,
  children,
})

/** 트리를 읽기 쉬운 모양으로: 폴더는 이름[자식…] */
const shape = (t: readonly TreeNode[]): string =>
  t.map((n) => (n.kind === 'folder' ? `${n.id}[${shape(n.children)}]` : n.id)).join(' ')

const base = () => [
  folder('ch1', [scene('a'), scene('b')]),
  folder('ch2', [scene('c')]),
  scene('d'),
]

describe('moveNode', () => {
  it('같은 폴더 안에서 순서를 바꾼다', () => {
    expect(shape(moveNode(base(), id('b'), { kind: 'before', id: id('a') }))).toBe(
      'ch1[b a] ch2[c] d',
    )
  })
  it('다른 폴더로 옮긴다', () => {
    expect(shape(moveNode(base(), id('a'), { kind: 'after', id: id('c') }))).toBe(
      'ch1[b] ch2[c a] d',
    )
  })
  it('폴더 안 맨 끝으로 넣는다', () => {
    expect(shape(moveNode(base(), id('d'), { kind: 'inside', id: id('ch1') }))).toBe(
      'ch1[a b d] ch2[c]',
    )
  })
  it('폴더째 옮긴다', () => {
    expect(shape(moveNode(base(), id('ch2'), { kind: 'before', id: id('ch1') }))).toBe(
      'ch2[c] ch1[a b] d',
    )
  })
  it('폴더를 자기 자손 안으로는 옮기지 않는다', () => {
    const t = [folder('ch1', [folder('sub', [scene('a')])])]
    expect(shape(moveNode(t, id('ch1'), { kind: 'inside', id: id('sub') }))).toBe('ch1[sub[a]]')
    expect(shape(moveNode(t, id('ch1'), { kind: 'after', id: id('a') }))).toBe('ch1[sub[a]]')
  })
  it('장면 안으로는 넣지 않고, 없는 대상·자기 자신은 그대로', () => {
    expect(shape(moveNode(base(), id('a'), { kind: 'inside', id: id('d') }))).toBe(shape(base()))
    expect(shape(moveNode(base(), id('a'), { kind: 'after', id: id('zz') }))).toBe(shape(base()))
    expect(shape(moveNode(base(), id('a'), { kind: 'after', id: id('a') }))).toBe(shape(base()))
  })
  it('원래 트리를 바꾸지 않는다', () => {
    const t = base()
    const before = JSON.stringify(t)
    moveNode(t, id('a'), { kind: 'after', id: id('d') })
    expect(JSON.stringify(t)).toBe(before)
  })
})

describe('add / remove / rename', () => {
  it('대상 뒤에 넣고, 대상이 없으면 바꾸지 않는다', () => {
    expect(shape(addNode(base(), scene('x'), { kind: 'after', id: id('a') }))).toBe(
      'ch1[a x b] ch2[c] d',
    )
    expect(shape(addNode(base(), scene('x')))).toBe('ch1[a b] ch2[c] d x')
    expect(shape(addNode(base(), scene('x'), { kind: 'after', id: id('nope') }))).toBe(
      shape(base()),
    )
  })
  it('폴더를 지우면 안의 장면도 사라진다', () => {
    const { tree, removed } = removeNode(base(), id('ch1'))
    expect(shape(tree)).toBe('ch2[c] d')
    expect(removed && allScenes([removed]).map((s) => s.id)).toEqual(['a', 'b'])
  })
  it('깊은 곳의 제목을 바꾼다', () => {
    expect(findNode(renameNode(base(), id('c'), '새 제목'), id('c'))?.title).toBe('새 제목')
  })
})

describe('장면 파일 경로', () => {
  it('한글 제목으로 읽을 수 있는 파일 이름을 만든다', () => {
    expect(sceneFileFor('첫 장면: 시작?', id('abcd1234'))).toBe('scenes/첫-장면-시작-abcd1234.md')
    expect(sceneFileFor('   ', id('abcd1234'))).toBe('scenes/장면-abcd1234.md')
    expect(sceneFileFor('../../etc', id('abcd1234'))).toBe('scenes/etc-abcd1234.md')
  })
  it('같은 제목이고 id 앞부분이 같아도 파일이 겹치지 않는다', () => {
    expect(sceneFileFor('새 장면', id('abcd1111'))).not.toBe(
      sceneFileFor('새 장면', id('abcd2222')),
    )
  })
  it('scenes/ 밖이나 상위 경로는 거부한다', () => {
    expect(isRelPath('scenes/a.md')).toBe(true)
    for (const bad of [
      'a.md',
      'scenes/../a.md',
      'scenes/sub/a.md',
      'C:/a.md',
      'scenes\\a.md',
      'scenes/a.txt',
    ]) {
      expect(isRelPath(bad), bad).toBe(false)
    }
  })
})

describe('새 장·부 이름 (번호)', () => {
  const sc = (id: string, title: string): TreeNode => ({
    kind: 'scene',
    id: id as NodeId,
    title,
    file: `scenes/${id}.md` as RelPath,
  })
  it('장은 원고 전체에서 가장 큰 번호 + 1, 부는 부끼리', async () => {
    const { nextTitle } = await import('../src/tree')
    const tree: TreeNode[] = [
      {
        kind: 'folder',
        id: 'p1' as NodeId,
        title: '1부',
        children: [sc('a', '1장'), sc('b', '프롤로그')],
      },
      { kind: 'folder', id: 'p2' as NodeId, title: '2부', children: [sc('c', '3장')] },
    ]
    expect(nextTitle(tree, 'scene')).toBe('4장')
    expect(nextTitle(tree, 'folder')).toBe('3부')
    expect(nextTitle([], 'scene')).toBe('1장')
    expect(nextTitle([], 'folder')).toBe('1부')
  })
})
