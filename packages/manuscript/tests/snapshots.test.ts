import { describe, expect, it } from 'vitest'
import { diffWords } from '../src/diff'
import {
  addSnapshot,
  parseSnapshots,
  removeSnapshot,
  serializeSnapshots,
  snapshotPath,
  type Snapshot,
} from '../src/snapshots'
import type { NodeId } from '../src/tree'

const text = (parts: ReturnType<typeof diffWords>, kind: 'same' | 'add' | 'del') =>
  parts
    .filter((p) => p.kind === kind)
    .map((p) => p.text)
    .join('|')

describe('낱말 비교', () => {
  it('바뀐 낱말만 추가·삭제로 보인다', () => {
    const d = diffWords('고양이가 마당에서 잔다', '고양이가 방에서 잔다')
    expect(text(d, 'del')).toBe('마당에서')
    expect(text(d, 'add')).toBe('방에서')
    expect(d.map((p) => p.text).join('')).toBe('고양이가 마당에서방에서 잔다')
  })
  it('같으면 하나로, 빈 글과 비교도 된다', () => {
    expect(diffWords('가 나', '가 나')).toEqual([{ kind: 'same', text: '가 나' }])
    expect(diffWords('', '새 글')).toEqual([{ kind: 'add', text: '새 글' }])
    expect(diffWords('옛 글', '')).toEqual([{ kind: 'del', text: '옛 글' }])
  })
  it('아주 긴 글은 줄 단위로 비교해 멈추지 않는다', () => {
    const a = Array.from({ length: 3000 }, (_, i) => `줄${i} 낱말 낱말`).join('\n')
    const b = a.replace('줄1500 ', '줄1500 바뀜 ')
    const t0 = Date.now()
    const d = diffWords(a, b)
    expect(Date.now() - t0).toBeLessThan(2000)
    expect(text(d, 'add')).toContain('바뀜')
  })
})

describe('스냅샷 파일', () => {
  const s1: Snapshot = { id: 'a1', at: '2026-11-30T01:00:00.000Z', name: '초고', text: '옛 글\n' }
  const s2: Snapshot = { id: 'a2', at: '2026-11-30T02:00:00.000Z', name: '', text: '새 글\n' }

  it('장면마다 파일 하나, 최근 것이 앞', () => {
    expect(snapshotPath('abc123' as NodeId)).toBe('snapshots/abc123.json')
    const items = addSnapshot(addSnapshot([], s1), s2)
    expect(items.map((s) => s.id)).toEqual(['a2', 'a1'])
    expect(removeSnapshot(items, 'a2').map((s) => s.id)).toEqual(['a1'])
  })

  it('저장하고 읽으면 같고, 없으면 빈 목록', () => {
    const items = [s2, s1]
    expect(parseSnapshots(serializeSnapshots(items))).toEqual({ ok: true, items })
    expect(parseSnapshots(null)).toEqual({ ok: true, items: [] })
  })

  it('망가진 파일은 오류 (덮어쓰지 않도록)', () => {
    expect(parseSnapshots('{망가짐').ok).toBe(false)
    expect(parseSnapshots(JSON.stringify({ format: '다른것', items: [] })).ok).toBe(false)
  })
})

describe('자동 스냅샷 개수 제한', () => {
  it('자동 스냅샷은 최근 10개만, 이름 붙인 스냅샷은 그대로', () => {
    let items: Snapshot[] = [
      { id: 'named', at: '2026-11-30T00:00:00.000Z', name: '초고', text: '' },
    ]
    for (let i = 0; i < 15; i++)
      items = addSnapshot(items, {
        id: `auto${i}`,
        at: '2026-11-30T01:00:00.000Z',
        name: '자동',
        text: '',
        auto: true,
      })
    expect(items.filter((s) => s.auto)).toHaveLength(10)
    expect(items[0]!.id).toBe('auto14')
    expect(items.some((s) => s.id === 'auto4')).toBe(false)
    expect(items.some((s) => s.id === 'named')).toBe(true)
    expect(parseSnapshots(serializeSnapshots(items))).toEqual({ ok: true, items })
  })
})
