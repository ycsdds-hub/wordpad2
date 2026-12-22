import { describe, expect, it } from 'vitest'
import {
  convertCase,
  DEFAULT_PAGE_SETUP,
  makeItFit,
  nextToggle,
  sortOrder,
  type FitItem,
  type PageSetup,
} from '../src'

describe('letter case', () => {
  it('changes letters only, and goes round lower, upper, title', () => {
    expect(convertCase("don't STOP 한글 2nd", 'title')).toBe("Don't Stop 한글 2nd")
    expect(convertCase('orld', 'title', false)).toBe('orld')
    expect([nextToggle('abc 가'), nextToggle('ABC 가'), nextToggle('Abc')]).toEqual([
      'upper',
      'title',
      'lower',
    ])
  })
})

describe('sorting', () => {
  const sorted = (texts: string[], mode: Parameters<typeof sortOrder>[1]) =>
    sortOrder(texts, mode).map((i) => texts[i])
  it('goes by the Korean alphabet and by number', () => {
    expect(sorted(['다', '가', '나'], 'asc')).toEqual(['가', '나', '다'])
    expect(sorted(['가', '다', '나'], 'desc')).toEqual(['다', '나', '가'])
    const numbers = ['없음', '1,200원', '9원', '30원']
    expect(sorted(numbers, 'numAsc')).toEqual(['9원', '30원', '1,200원', '없음'])
    expect(sorted(numbers, 'numDesc')).toEqual(['1,200원', '30원', '9원', '없음'])
  })
})

describe('make it fit', () => {
  const all: FitItem[] = ['left', 'right', 'top', 'bottom', 'font', 'line']
  // pages grow with the letters and the margins
  const count = (length: number) => {
    const seen: string[] = []
    return {
      seen,
      pages: async (s: PageSetup) => {
        seen.push(JSON.stringify(s))
        const area = (210 - s.margin.left - s.margin.right) * (297 - s.margin.top - s.margin.bottom)
        return Math.ceil((length * s.fontPt * s.fontPt * s.lineHeight) / area)
      },
    }
  }
  it('finds the largest setting within the pages, counting each setting once', async () => {
    const { seen, pages } = count(2000)
    for (const target of [6, 10, 14]) {
      const found = await makeItFit(DEFAULT_PAGE_SETUP, all, target, pages)
      expect(found).toMatchObject({ kind: 'ok', pages: target })
      expect(new Set(seen).size).toBe(seen.length)
      seen.length = 0
    }
  })
  it('says when it cannot', async () => {
    const { pages } = count(2000)
    expect((await makeItFit(DEFAULT_PAGE_SETUP, all, 1, pages)).kind).toBe('tooLong')
    expect((await makeItFit(DEFAULT_PAGE_SETUP, ['line'], 500, pages)).kind).toBe('tooShort')
  })
})
