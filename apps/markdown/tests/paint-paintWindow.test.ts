import { describe, expect, it } from 'vitest'
import {
  MIN_WINDOW,
  canvasPresets,
  canvasSide,
  clampWindow,
  defaultWindow,
} from '../src/renderer/manuscript/paint/paintWindow'

describe('그림판 창 자리·크기', () => {
  it('처음엔 적당한 크기로 화면 가운데', () => {
    const b = defaultWindow(1600, 1000)
    expect(b.w).toBeLessThanOrEqual(900)
    expect(b.h).toBeLessThanOrEqual(700)
    expect(b.w).toBeGreaterThanOrEqual(600)
    expect(b.x).toBe(Math.round((1600 - b.w) / 2))
    expect(b.y).toBe(Math.round((1000 - b.h) / 2))
  })

  it('작은 앱 창에서는 그 안에 들어간다', () => {
    const b = defaultWindow(500, 400)
    expect(b.x).toBeGreaterThanOrEqual(0)
    expect(b.y).toBeGreaterThanOrEqual(0)
    expect(b.x + b.w).toBeLessThanOrEqual(500)
    expect(b.y + b.h).toBeLessThanOrEqual(400)
  })

  it('아주 작게까지 줄지만 최소 크기 밑으로는 안 줄고, 앱 창보다 크게는 안 된다', () => {
    expect(clampWindow({ x: 10, y: 10, w: 5, h: 5 }, 1600, 1000)).toMatchObject({
      w: MIN_WINDOW.w,
      h: MIN_WINDOW.h,
    })
    expect(clampWindow({ x: 0, y: 0, w: 5000, h: 5000 }, 1600, 1000)).toMatchObject({
      w: 1600,
      h: 1000,
    })
    expect(MIN_WINDOW.w).toBeLessThanOrEqual(260)
    expect(MIN_WINDOW.h).toBeLessThanOrEqual(180)
  })

  it('끌어서 화면 밖으로 사라지지 않는다 (제목 줄이 보이게)', () => {
    const off = clampWindow({ x: -2000, y: -500, w: 400, h: 300 }, 1600, 1000)
    expect(off.x + off.w).toBeGreaterThan(40)
    expect(off.y).toBeGreaterThanOrEqual(0)
    const far = clampWindow({ x: 5000, y: 5000, w: 400, h: 300 }, 1600, 1000)
    expect(far.x).toBeLessThan(1600 - 40)
    expect(far.y).toBeLessThan(1000 - 20)
  })
})

describe('그림 크기', () => {
  it('화면 전체부터 아바타·아이콘까지 고를 수 있다', () => {
    const p = canvasPresets(1920, 1080)
    expect(p[0]).toMatchObject({ w: 1920, h: 1080 })
    expect(p[0]!.label).toContain('화면 전체')
    for (const side of [256, 128, 64, 32])
      expect(p.some((x) => x.w === side && x.h === side)).toBe(true)
    expect(p.some((x) => x.w === 600 && x.h === 320)).toBe(true)
  })

  it('아주 큰 모니터도 캔버스 최대 크기 안으로', () => {
    const [full] = canvasPresets(8000, 5000)
    expect(full!.w).toBeLessThanOrEqual(4000)
    expect(full!.h).toBeLessThanOrEqual(4000)
  })

  it('직접 쓴 가로·세로는 16~4000 안으로, 숫자가 아니면 null', () => {
    expect(canvasSide('64')).toBe(64)
    expect(canvasSide('3')).toBe(16)
    expect(canvasSide('99999')).toBe(4000)
    expect(canvasSide('12.6')).toBe(16)
    expect(canvasSide('100.4')).toBe(100)
    expect(canvasSide('')).toBeNull()
    expect(canvasSide('abc')).toBeNull()
  })
})
