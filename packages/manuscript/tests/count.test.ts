import { describe, expect, it } from 'vitest'
import { countText, goalProgress, sumCounts } from '../src/count'
import { parseManifest, serializeManifest, type Manifest } from '../src/manifest'
import { projectReducer } from '../src/project'
import type { NodeId, RelPath, SceneNode } from '../src/tree'

describe('글자 수', () => {
  it('공백 포함·공백 뺀 수를 센다 (한글·영문·이모지 한 글자씩)', () => {
    expect(countText('한글 abc 😀')).toEqual({ chars: 8, noSpace: 6 })
    expect(countText('')).toEqual({ chars: 0, noSpace: 0 })
  })
  it('합친다', () => {
    expect(
      sumCounts([
        { chars: 3, noSpace: 2 },
        { chars: 5, noSpace: 5 },
      ]),
    ).toEqual({ chars: 8, noSpace: 7 })
  })
  it('목표 대비 비율 (0~1로 자름, 목표 없으면 null)', () => {
    expect(goalProgress(500, 1000)).toBe(0.5)
    expect(goalProgress(1500, 1000)).toBe(1)
    expect(goalProgress(10, undefined)).toBeNull()
    expect(goalProgress(10, 0)).toBeNull()
  })
})

describe('목표·시놉시스는 wordpad.json에 저장된다', () => {
  const scene: SceneNode = {
    kind: 'scene',
    id: 's1' as NodeId,
    title: '가',
    file: 'scenes/가.md' as RelPath,
  }
  const m: Manifest = { format: 'wordpad/1', title: '원고', tree: [scene] }

  it('장면 목표·원고 목표·시놉시스를 정하고, 읽고 쓰면 같다', () => {
    let n = projectReducer(m, { kind: 'setTarget', id: scene.id, target: 2000 })
    n = projectReducer(n, { kind: 'setTarget', id: null, target: 100000 })
    n = projectReducer(n, { kind: 'setSynopsis', id: scene.id, synopsis: '주인공이 떠난다' })
    expect(n.target).toBe(100000)
    expect(n.tree[0]).toMatchObject({ target: 2000, synopsis: '주인공이 떠난다' })
    const back = parseManifest(serializeManifest(n))
    expect(back.ok && back.manifest).toEqual(n)
  })

  it('목표를 지우면 필드가 없어진다', () => {
    let n = projectReducer(m, { kind: 'setTarget', id: scene.id, target: 2000 })
    n = projectReducer(n, { kind: 'setTarget', id: scene.id, target: null })
    expect('target' in n.tree[0]!).toBe(false)
  })

  it('예전 파일(새 필드 없음)도 그대로 읽힌다', () => {
    expect(parseManifest(serializeManifest(m)).ok).toBe(true)
  })

  it('목표는 양의 정수만 받는다', () => {
    const bad = JSON.stringify({ ...m, target: -5 })
    expect(parseManifest(bad).ok).toBe(false)
  })
})

describe('글자 수 창', () => {
  it('글자·단어(어절)·문단·원고지 매수', async () => {
    const { docStats } = await import('../src/count')
    expect(docStats(['가나 다라', '', '  마 '])).toEqual({
      chars: 9,
      noSpace: 5,
      words: 3,
      paragraphs: 2,
      manuscriptPages: 1,
    })
    expect(docStats(['가'.repeat(401)]).manuscriptPages).toBe(3)
    expect(docStats([])).toEqual({
      chars: 0,
      noSpace: 0,
      words: 0,
      paragraphs: 0,
      manuscriptPages: 0,
    })
  })
})
