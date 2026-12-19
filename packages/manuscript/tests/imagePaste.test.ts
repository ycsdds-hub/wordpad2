// wordpad2 fork: ported from wordpad src/domain/imagePaste.test.ts (same author)
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PASTE,
  fitRow,
  formatLayers,
  parseLayers,
  parsePastePrefs,
  usedAsLayer,
  type Layers,
} from '../src/imagePaste'

describe('한 줄에 나란히 놓인 그림 폭 맞추기', () => {
  it('다 들어가면 그대로', () => {
    expect(fitRow([100, 200], 400, 4)).toEqual([100, 200])
  })
  it('넘치면 같은 비율로 줄여 사이 틈까지 한 줄에 들어가게', () => {
    const w = fitRow([300, 300, 200], 400, 4)
    expect(w.reduce((a, b) => a + b, 0) + 4 * 3).toBeLessThanOrEqual(400)
    expect(w[0]).toBe(w[1])
    expect(w[0]! / w[2]!).toBeCloseTo(1.5, 1)
  })
  it('아주 좁아도 너무 작게는 줄이지 않는다', () => {
    expect(fitRow([500, 500], 10, 4).every((x) => x >= 24)).toBe(true)
  })
})

describe('합친 그림의 원본 기록', () => {
  const l: Layers = {
    base: 'assets/b 1.png',
    items: [
      { file: 'assets/x.png', x: 10, y: 20, w: 30, h: 40 },
      { file: 'assets/y.png', x: 0, y: 0, w: 5, h: 6 },
    ],
  }
  it('글로 쓰고 다시 읽는다 (빈칸·따옴표 없이)', () => {
    const s = formatLayers(l)
    expect(s).not.toContain('"')
    expect(s).not.toContain('b 1')
    expect(parseLayers(s)).toEqual(l)
  })
  it('모르는 글이나 망가진 것은 null', () => {
    expect(parseLayers(null)).toBeNull()
    expect(parseLayers('그냥 제목')).toBeNull()
    expect(parseLayers('wp-layers assets/a.png@base assets/x.png@1,2')).toBeNull()
  })
  it('원본으로 쓰는 그림 파일인지 안다', () => {
    const md = `![그림판](assets/m.png "${formatLayers(l)}")`
    expect(usedAsLayer(md, 'assets/x.png')).toBe(true)
    expect(usedAsLayer(md, 'assets/z.png')).toBe(false)
  })
})

describe('붙여넣기 설정', () => {
  it('없거나 망가지면 기본 (나란히, 넘치면 다음 줄)', () => {
    expect(parsePastePrefs(null)).toEqual(DEFAULT_PASTE)
    expect(parsePastePrefs('{')).toEqual(DEFAULT_PASTE)
    expect(DEFAULT_PASTE).toEqual({ place: 'beside', overflow: 'wrap' })
  })
  it('저장한 것을 읽고, 모르는 값은 기본으로', () => {
    expect(parsePastePrefs('{"place":"own-line","overflow":"shrink"}')).toEqual({
      place: 'own-line',
      overflow: 'shrink',
    })
    expect(parsePastePrefs('{"place":"x","overflow":"shrink"}')).toEqual({
      place: 'beside',
      overflow: 'shrink',
    })
  })
})
