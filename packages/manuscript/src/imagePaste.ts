// wordpad2 fork: ported from wordpad src/domain/imagePaste.ts (same author)
/** 그림 붙여넣기: 나란히 놓기·폭 맞추기, 그림 안에 합친 그림의 원본 기록, 붙여넣기 설정 (화면 없는 로직) */

const MIN_WIDTH = 24

/** 한 줄에 나란히 놓인 그림들의 폭: 사이 틈(gap)까지 avail 안에 들어가게 같은 비율로 줄인다. 다 들어가면 그대로. */
export function fitRow(widths: readonly number[], avail: number, gap: number): number[] {
  const total = widths.reduce((a, b) => a + b, 0)
  const room = avail - gap * widths.length
  if (total <= room || total <= 0) return [...widths]
  const k = Math.max(0, room) / total
  return widths.map((w) => Math.max(MIN_WIDTH, Math.floor(w * k)))
}

/** 합친 그림 안에 올린 그림 하나: 파일과 바탕 그림 픽셀 자리 */
export type Layer = { file: string; x: number; y: number; w: number; h: number }
/** 합친 그림의 원본: 합치기 전 바탕 그림 + 올린 그림들 (나중에 떼어 낼 때 쓴다) */
export type Layers = { base: string; items: Layer[] }

const TAG = 'wp-layers'

/** Markdown 그림 제목 칸에 넣을 글: `wp-layers 바탕@base 파일@x,y,w,h …` (파일 이름은 encodeURI라 빈칸·따옴표가 없다) */
export function formatLayers(l: Layers): string {
  return [
    TAG,
    `${encodeURI(l.base)}@base`,
    ...l.items.map((i) => `${encodeURI(i.file)}@${[i.x, i.y, i.w, i.h].map(Math.round).join(',')}`),
  ].join(' ')
}

export function parseLayers(s: string | null | undefined): Layers | null {
  const parts = (s ?? '').trim().split(/\s+/)
  if (parts[0] !== TAG || parts.length < 2) return null
  const base = /^(.+)@base$/.exec(parts[1]!)
  if (!base) return null
  const items: Layer[] = []
  for (const p of parts.slice(2)) {
    const m = /^(.+)@(-?\d+),(-?\d+),(\d+),(\d+)$/.exec(p)
    if (!m) return null
    items.push({ file: decodeURI(m[1]!), x: Number(m[2]), y: Number(m[3]), w: Number(m[4]), h: Number(m[5]) })
  }
  return { base: decodeURI(base[1]!), items }
}

/** 그림 파일이 합친 그림의 원본으로 쓰이는지 (Markdown 글 안에서) */
export const usedAsLayer = (markdown: string, file: string) =>
  markdown.includes(`${TAG} `) && markdown.includes(`${encodeURI(file)}@`)

/**
 * 장에 그림을 붙여넣을 때의 기본 (이 컴퓨터의 취향, localStorage).
 * place: beside = 커서가 그림 바로 뒤면 그 옆에 나란히, own-line = 늘 새 줄.
 * overflow: 나란히 놓다 줄 폭을 넘으면 다음 줄로(wrap) / 모두 줄여 한 줄에(shrink)
 */
export type PastePrefs = { place: 'beside' | 'own-line'; overflow: 'wrap' | 'shrink' }
export const DEFAULT_PASTE: PastePrefs = { place: 'beside', overflow: 'wrap' }
/** 옛 wordpad와 같은 열쇠 */
export const PASTE_KEY = 'wordpad.imagePaste'

export function parsePastePrefs(s: string | null): PastePrefs {
  let o: Record<string, unknown> = {}
  try {
    const v: unknown = JSON.parse(s ?? '{}')
    if (v && typeof v === 'object') o = v as Record<string, unknown>
  } catch {
    // 망가졌으면 기본
  }
  return {
    place: o.place === 'own-line' ? 'own-line' : DEFAULT_PASTE.place,
    overflow: o.overflow === 'shrink' ? 'shrink' : DEFAULT_PASTE.overflow,
  }
}
