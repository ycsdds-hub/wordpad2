import { describe, expect, it } from 'vitest'
import { compile, safeFileName } from '../src/compile'
import type { TreeNode } from '../src/tree'

const scene = (id: string): TreeNode =>
  ({ kind: 'scene', id, title: id, file: `scenes/${id}.md` }) as TreeNode
const tree = [
  { kind: 'folder', id: 'p', title: '1부', children: [scene('a'), scene('b')] },
  scene('c'),
] as TreeNode[]
const texts = new Map([
  ['a', '가'],
  ['b', '나'],
  ['c', '다'],
])

describe('compile', () => {
  it('goes through the outline in order, with separators only between chapters side by side', () => {
    const kinds = compile(tree, texts, { sceneTitles: false, separators: true }).map((b) =>
      b.kind === 'scene' ? b.markdown : b.kind,
    )
    expect(kinds).toEqual(['heading', '가', 'separator', '나', '다'])
  })
  it('names the chapters when asked', () => {
    const titles = compile(tree, texts, { sceneTitles: true, separators: false }).filter(
      (b) => b.kind === 'sceneTitle',
    )
    expect(titles).toHaveLength(3)
  })
  it('makes a file name Windows accepts', () => {
    expect(safeFileName('a/b:c?')).toBe('a_b_c_')
    expect(safeFileName('줄\n바꿈.')).toBe('줄_바꿈')
    expect(safeFileName('CON')).toBe('CON_')
    expect(safeFileName('  ')).toBe('원고')
  })
})
