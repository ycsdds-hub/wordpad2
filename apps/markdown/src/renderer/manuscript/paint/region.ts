// wordpad2 fork: ported from wordpad src/paint (same author)
// 그림판 영역 선택·확대·글자에 쓰는 계산 (화면 없음, 단위 시험).
import type { Point } from './surface'

export type Rect = { x: number; y: number; w: number; h: number }

/** 두 점으로 만든 사각형 (캔버스 W×H 안으로 자름). 너무 작으면(2px 미만) null */
export function rectFrom(a: Point, b: Point, W: number, H: number): Rect | null {
  const x0 = Math.max(0, Math.min(a.x, b.x))
  const y0 = Math.max(0, Math.min(a.y, b.y))
  const x1 = Math.min(W, Math.max(a.x, b.x))
  const y1 = Math.min(H, Math.max(a.y, b.y))
  if (x1 - x0 < 2 || y1 - y0 < 2) return null
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

export const ZOOMS = [0.5, 1, 2, 4] as const

/** 확대 단계 하나 위(+1)·아래(-1). 끝이면 그대로 */
export function stepZoom(z: number, dir: 1 | -1): number {
  const i = ZOOMS.findIndex((v) => v === z)
  const at = i < 0 ? 1 : i
  return ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, at + dir))]!
}

export const FONT_SIZES = [12, 16, 20, 24, 32, 48, 72]
export const TEXT_FONT = '"Malgun Gothic", "맑은 고딕", sans-serif'
export const LINE_HEIGHT = 1.25

/** 글자 칸의 글 → 그릴 줄들 (끝의 빈 줄은 뺌). 모두 빈칸이면 [] */
export function textLines(s: string): string[] {
  const lines = s.replace(/\r\n?/g, '\n').split('\n')
  while (lines.length && lines[lines.length - 1]!.trim() === '') lines.pop()
  return lines.some((l) => l.trim() !== '') ? lines : []
}
