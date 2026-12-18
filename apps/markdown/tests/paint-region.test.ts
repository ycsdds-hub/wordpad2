import { describe, expect, it } from 'vitest'
import { rectFrom, stepZoom, textLines } from '../src/renderer/manuscript/paint/region'

describe('영역 선택 사각형', () => {
  it('어느 쪽으로 끌어도 왼쪽 위 + 폭·높이', () => {
    expect(rectFrom({ x: 50, y: 40 }, { x: 10, y: 20 }, 100, 100)).toEqual({
      x: 10,
      y: 20,
      w: 40,
      h: 20,
    })
  })
  it('캔버스 밖은 자른다', () => {
    expect(rectFrom({ x: -5, y: 90 }, { x: 30, y: 150 }, 100, 100)).toEqual({
      x: 0,
      y: 90,
      w: 30,
      h: 10,
    })
  })
  it('거의 누르기만 하면 선택 없음', () => {
    expect(rectFrom({ x: 5, y: 5 }, { x: 6, y: 30 }, 100, 100)).toBeNull()
  })
})

describe('확대 단계', () => {
  it('50% ↔ 100% ↔ 200% ↔ 400%, 끝에서 멈춤', () => {
    expect(stepZoom(1, 1)).toBe(2)
    expect(stepZoom(1, -1)).toBe(0.5)
    expect(stepZoom(4, 1)).toBe(4)
    expect(stepZoom(0.5, -1)).toBe(0.5)
    expect(stepZoom(3, 1)).toBe(2) // 모르는 값은 100%에서
  })
})

describe('글자 줄', () => {
  it('줄 나눔을 지키고 끝의 빈 줄은 뺀다', () => {
    expect(textLines('가나\r\n다\n\n')).toEqual(['가나', '다'])
  })
  it('빈칸뿐이면 그리지 않는다', () => {
    expect(textLines('  \n ')).toEqual([])
  })
})
