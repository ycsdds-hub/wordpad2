// wordpad2 fork: ported from wordpad src/paint (same author)
// 그림판 떠 있는 창의 자리·크기와 그림(캔버스) 크기 고르기 (화면 없음, 단위 시험).
import { MAX_SIDE, MIN_SIDE } from './surface'

export type Box = { x: number; y: number; w: number; h: number }

/** 창을 이보다 작게는 줄이지 않는다 (도구 막대 몇 줄과 작은 캔버스가 보일 만큼) */
export const MIN_WINDOW = { w: 240, h: 160 }
/** 처음 뜰 때 크기 (예전 장 안 그림판과 비슷하게) */
const DEFAULT_WINDOW = { w: 860, h: 640 }
/** 창을 끌어 옮길 때 화면에 남겨 둘 너비 (다시 잡을 수 있게) */
const KEEP_VISIBLE = 80
const TITLE_HEIGHT = 32

/** 처음 자리: 적당한 크기로 앱 창 가운데 (작은 앱 창이면 그 안에 맞춤) */
export function defaultWindow(vw: number, vh: number): Box {
  const w = Math.min(DEFAULT_WINDOW.w, Math.max(MIN_WINDOW.w, vw - 32), vw)
  const h = Math.min(DEFAULT_WINDOW.h, Math.max(MIN_WINDOW.h, vh - 32), vh)
  return { x: Math.round((vw - w) / 2), y: Math.round((vh - h) / 2), w, h }
}

/** 크기는 최소~앱 창, 자리는 제목 줄 일부가 늘 보이게 */
export function clampWindow(b: Box, vw: number, vh: number): Box {
  const w = Math.round(Math.min(vw, Math.max(Math.min(MIN_WINDOW.w, vw), b.w)))
  const h = Math.round(Math.min(vh, Math.max(Math.min(MIN_WINDOW.h, vh), b.h)))
  const keep = Math.min(KEEP_VISIBLE, w)
  const x = Math.round(Math.min(vw - keep, Math.max(keep - w, b.x)))
  const y = Math.round(Math.min(vh - TITLE_HEIGHT, Math.max(0, b.y)))
  return { x, y, w, h }
}

export type CanvasPreset = { label: string; w: number; h: number }

/** 그림 크기 고르기: 화면 전체(모니터 크기)부터 아바타·아이콘까지 */
export function canvasPresets(screenW: number, screenH: number): CanvasPreset[] {
  const fw = clampSide(screenW)
  const fh = clampSide(screenH)
  return [
    { label: `화면 전체 ${fw}×${fh}`, w: fw, h: fh },
    { label: '보통 600×320', w: 600, h: 320 },
    { label: '정사각 512×512', w: 512, h: 512 },
    { label: '아바타 256×256', w: 256, h: 256 },
    { label: '아바타 128×128', w: 128, h: 128 },
    { label: '아바타 64×64', w: 64, h: 64 },
    { label: '아이콘 32×32', w: 32, h: 32 },
  ]
}

/** 직접 쓴 가로·세로 → 캔버스 한 변 (숫자가 아니면 null) */
export function canvasSide(text: string): number | null {
  if (text.trim() === '') return null
  const n = Number(text)
  return Number.isFinite(n) ? clampSide(n) : null
}

function clampSide(n: number): number {
  return Math.max(MIN_SIDE, Math.min(MAX_SIDE, Math.round(n)))
}
