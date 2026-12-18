import { describe, expect, it } from 'vitest'
import {
  floodFill,
  hexToRgba,
  rgbaToHex,
  toCanvasPoint,
} from '../src/renderer/manuscript/paint/fill'

/** w×h 흰 그림, walls 자리는 검정 */
function image(w: number, h: number, walls: [number, number][] = []) {
  const data = new Uint8ClampedArray(w * h * 4).fill(255)
  for (const [x, y] of walls) data.set([0, 0, 0, 255], (y * w + x) * 4)
  return { data, width: w, height: h }
}
const px = (img: ReturnType<typeof image>, x: number, y: number) =>
  Array.from(img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4))

describe('채우기', () => {
  it('벽 안쪽만 칠한다', () => {
    // 5×5, 가운데 세로 벽 x=2
    const img = image(
      5,
      5,
      [0, 1, 2, 3, 4].map((y) => [2, y] as [number, number]),
    )
    const n = floodFill(img, 0, 0, [255, 0, 0, 255])
    expect(n).toBe(10)
    expect(px(img, 1, 4)).toEqual([255, 0, 0, 255])
    expect(px(img, 2, 2)).toEqual([0, 0, 0, 255])
    expect(px(img, 3, 0)).toEqual([255, 255, 255, 255])
  })

  it('같은 색이거나 밖을 누르면 아무것도 안 한다', () => {
    const img = image(3, 3)
    expect(floodFill(img, 1, 1, [255, 255, 255, 255])).toBe(0)
    expect(floodFill(img, 5, 1, [0, 0, 0, 255])).toBe(0)
  })

  it('오목한 모양도 빠짐없이 칠한다', () => {
    // U 모양 벽 안에서 위아래로 돌아가는 자리
    const walls: [number, number][] = [
      [1, 0],
      [1, 1],
      [1, 2],
      [2, 2],
      [3, 2],
      [3, 1],
      [3, 0],
    ]
    const img = image(5, 4, walls)
    expect(floodFill(img, 0, 0, [0, 0, 255, 255])).toBe(20 - walls.length - 2) // 안쪽 (2,0),(2,1)은 따로
    expect(px(img, 2, 0)).toEqual([255, 255, 255, 255])
    expect(px(img, 4, 0)).toEqual([0, 0, 255, 255])
  })
})

describe('색·좌표', () => {
  it('hex 왕복', () => {
    expect(hexToRgba('#ff8000')).toEqual([255, 128, 0, 255])
    expect(rgbaToHex([255, 128, 0, 255])).toBe('#ff8000')
  })
  it('줄여 보이는 캔버스 좌표', () => {
    expect(
      toCanvasPoint(
        150,
        60,
        { left: 100, top: 50, width: 200, height: 100 },
        { width: 800, height: 400 },
      ),
    ).toEqual({ x: 200, y: 40 })
  })
})
