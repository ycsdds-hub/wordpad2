import { z } from 'zod'

/**
 * 내보내기 쪽 설정 (WPS "쪽 배치"·"머리글/바닥글"·"참조 > 목차" 비교).
 * 원고와 같이 다니도록 wordpad.json의 `pageSetup`에 둔다(없으면 기본값). docx와 PDF(인쇄) 둘 다 이걸 따른다.
 */
export const PAPERS = {
  A4: { w: 210, h: 297 },
  A5: { w: 148, h: 210 },
  B5: { w: 182, h: 257 },
  Letter: { w: 216, h: 279 },
} as const
export type Paper = keyof typeof PAPERS

/** 쪽 번호: 없음 · 1 · - 1 - · 1 / 10 */
export type PageNumberStyle = 'none' | 'plain' | 'dash' | 'ofTotal'
/** 새 쪽에서 시작: 없음 · 부마다 · 부와 장마다 */
export type NewPageFor = 'none' | 'part' | 'chapter'

export type Margins = { top: number; bottom: number; left: number; right: number }

export type PageSetup = {
  paper: Paper
  landscape: boolean
  /** mm */
  margin: Margins
  /** 머리글·바닥글 글. `{제목}` = 원고 제목. 빈 글 = 없음 */
  header: string
  footer: string
  pageNumber: PageNumberStyle
  /** 첫 쪽을 표지로(원고 제목, 머리글·쪽 번호 없음) */
  titlePage: boolean
  /** 앞에 목차 쪽(부·장 이름) */
  toc: boolean
  newPageFor: NewPageFor
  /** 본문 글자 크기(pt)와 줄 간격(배). 쪽 수 맞추기(WordPerfect Make It Fit)가 바꾼다 */
  fontPt: number
  lineHeight: number
  /** 단 수 (WordPerfect 서식 › 단). 1 = 단 없음. 장 본문을 신문처럼 나란한 단으로 */
  columns: Columns
}

export type Columns = 1 | 2 | 3
/** 단 사이 간격(mm) = 본문 글자 2자 넓이 */
export const columnGapMm = (p: Pick<PageSetup, 'fontPt'>): number =>
  Math.round(charWidthMm(p.fontPt) * 2 * 10) / 10

/** 인쇄 본문 기본 글자 크기·줄 간격 (styles.css .print-view 와 같음) */
export const BASE_FONT_PT = 11
export const BASE_LINE_HEIGHT = 1.7

/** 글자 한 자의 넓이(mm): 한글은 정사각형이라 글자 크기(pt)와 같다. 1pt = 25.4/72 mm */
export const charWidthMm = (pt: number): number => (pt * 25.4) / 72
/** 기본 여백 = 글자 5자 넓이 (2026-12-07 사용자 요청: 위·아래·양옆 모두). 11pt면 19.5mm */
export const MARGIN_CHARS = 5
export const DEFAULT_MARGIN_MM = Math.round(charWidthMm(BASE_FONT_PT) * MARGIN_CHARS * 2) / 2

export const DEFAULT_PAGE_SETUP: PageSetup = {
  paper: 'A4',
  landscape: false,
  margin: {
    top: DEFAULT_MARGIN_MM,
    bottom: DEFAULT_MARGIN_MM,
    left: DEFAULT_MARGIN_MM,
    right: DEFAULT_MARGIN_MM,
  },
  header: '',
  footer: '',
  pageNumber: 'dash',
  titlePage: false,
  toc: false,
  newPageFor: 'part',
  fontPt: BASE_FONT_PT,
  lineHeight: BASE_LINE_HEIGHT,
  columns: 1,
}

const mm = z.number().min(0).max(80)
const D = DEFAULT_PAGE_SETUP
/** 하나씩 따로 검증해서, 틀린 칸만 기본값으로 (다른 칸은 살린다) */
const schema = z.object({
  paper: z.enum(['A4', 'A5', 'B5', 'Letter']).catch(D.paper),
  landscape: z.boolean().catch(D.landscape),
  margin: z
    .object({
      top: mm.catch(D.margin.top),
      bottom: mm.catch(D.margin.bottom),
      left: mm.catch(D.margin.left),
      right: mm.catch(D.margin.right),
    })
    .catch(D.margin),
  header: z.string().max(200).catch(D.header),
  footer: z.string().max(200).catch(D.footer),
  pageNumber: z.enum(['none', 'plain', 'dash', 'ofTotal']).catch(D.pageNumber),
  titlePage: z.boolean().catch(D.titlePage),
  toc: z.boolean().catch(D.toc),
  newPageFor: z.enum(['none', 'part', 'chapter']).catch(D.newPageFor),
  fontPt: z.number().min(6).max(24).catch(D.fontPt),
  lineHeight: z.number().min(1).max(3).catch(D.lineHeight),
  columns: z.union([z.literal(1), z.literal(2), z.literal(3)]).catch(D.columns),
})

export function parsePageSetup(raw: unknown): PageSetup {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_PAGE_SETUP
  const withDefaults = { ...D, ...raw }
  const margin: unknown = 'margin' in raw ? raw.margin : undefined
  const r = schema.safeParse({
    ...withDefaults,
    margin: typeof margin === 'object' && margin !== null ? { ...D.margin, ...margin } : D.margin,
  })
  return r.success ? r.data : DEFAULT_PAGE_SETUP
}

/** 용지 크기(mm), 가로면 바꿈 */
export function pageSize(p: PageSetup): { w: number; h: number } {
  const s = PAPERS[p.paper]
  return p.landscape ? { w: s.h, h: s.w } : { w: s.w, h: s.h }
}

export const fillTemplate = (template: string, title: string): string =>
  template.replaceAll('{제목}', title)

export function pageNumberText(style: PageNumberStyle, page: string, total: string): string {
  switch (style) {
    case 'none':
      return ''
    case 'plain':
      return page
    case 'dash':
      return `- ${page} -`
    case 'ofTotal':
      return `${page} / ${total}`
  }
}

const cssString = (s: string) =>
  `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`

/** 쪽 번호를 CSS content 값으로 (Chromium 쪽 여백 상자 @bottom-center) */
function pageNumberCss(style: PageNumberStyle): string {
  switch (style) {
    case 'none':
      return 'none'
    case 'plain':
      return 'counter(page)'
    case 'dash':
      return '"- " counter(page) " -"'
    case 'ofTotal':
      return 'counter(page) " / " counter(pages)'
  }
}

/** PDF(인쇄)용 @page 규칙. 머리글은 위 가운데, 바닥글은 아래 왼쪽, 쪽 번호는 아래 가운데. */
export function printCss(p: PageSetup, title: string): string {
  const { w, h } = pageSize(p)
  const m = p.margin
  const header = fillTemplate(p.header, title).trim()
  const footer = fillTemplate(p.footer, title).trim()
  const box = (where: string, content: string) =>
    `  @${where} { content: ${content}; font-size: 9pt; color: #666; }\n`
  let css = `@page {\n  size: ${w}mm ${h}mm;\n  margin: ${m.top}mm ${m.right}mm ${m.bottom}mm ${m.left}mm;\n`
  if (header) css += box('top-center', cssString(header))
  if (footer) css += box('bottom-left', cssString(footer))
  if (p.pageNumber !== 'none') css += box('bottom-center', pageNumberCss(p.pageNumber))
  css += '}\n'
  if (p.titlePage)
    css +=
      '@page :first {\n  @top-center { content: none; }\n  @bottom-left { content: none; }\n  @bottom-center { content: none; }\n}\n'
  if (p.fontPt !== BASE_FONT_PT || p.lineHeight !== BASE_LINE_HEIGHT)
    css += `.print-view.print-view.print-view { font-size: ${p.fontPt}pt; line-height: ${p.lineHeight}; }\n`
  // 단: 장 본문만 나눈다 (부·장 제목, 표지, 목차는 쪽 너비 그대로 — WordPerfect에서 제목 다음에 단을 켠 모양)
  if (p.columns > 1)
    css += `.print-view .print-scene { column-count: ${p.columns}; column-gap: ${columnGapMm(p)}mm; }\n`
  return css
}

// ── 쪽 수 맞추기 (WordPerfect "Make It Fit", wpwin16.dll 0x21898248·0x218981b6) ─────────────

/** 바꿀 항목. 원본은 비트 1 왼 여백, 2 오른 여백, 4 위, 8 아래, 0x10 글자 크기, 0x20 줄 간격 */
export type FitItem = 'left' | 'right' | 'top' | 'bottom' | 'font' | 'line'
export const FIT_ITEMS: readonly { item: FitItem; label: string; bit: number }[] = [
  { item: 'left', label: '왼쪽 여백', bit: 0x1 },
  { item: 'right', label: '오른쪽 여백', bit: 0x2 },
  { item: 'top', label: '위 여백', bit: 0x4 },
  { item: 'bottom', label: '아래 여백', bit: 0x8 },
  { item: 'font', label: '글자 크기', bit: 0x10 },
  { item: 'line', label: '줄 간격', bit: 0x20 },
]

/** 한 배율(t)로 고른 항목을 키우거나 줄인 쪽 설정. 범위는 쓸 수 있는 값 안으로 자른다 (범위는 추정) */
export const FIT_LIMITS = {
  marginMin: 5,
  marginMax: 60,
  fontMin: 7,
  fontMax: 18,
  lineMin: 1.1,
  lineMax: 2.6,
} as const
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(2))

export function scaleSetup(base: PageSetup, items: readonly FitItem[], t: number): PageSetup {
  const L = FIT_LIMITS
  const m = { ...base.margin }
  for (const k of ['left', 'right', 'top', 'bottom'] as const)
    if (items.includes(k)) m[k] = round(clamp(base.margin[k] * t, L.marginMin, L.marginMax), 0.5)
  return {
    ...base,
    margin: m,
    fontPt: items.includes('font')
      ? round(clamp(base.fontPt * t, L.fontMin, L.fontMax), 0.5)
      : base.fontPt,
    lineHeight: items.includes('line')
      ? round(clamp(base.lineHeight * t, L.lineMin, L.lineMax), 0.05)
      : base.lineHeight,
  }
}

export type FitResult =
  { kind: 'ok'; setup: PageSetup; pages: number } | { kind: 'tooLong' | 'tooShort'; pages: number }

/**
 * 원하는 쪽 수에 맞는 쪽 설정을 찾는다. pagesFor(setup) = 그 설정으로 그렸을 때의 쪽 수 (배율이 클수록 늘거나 같다).
 * 배율 t를 0.5~1.6 사이에서 반으로 나눠 찾으며, 원하는 쪽 수 안에 드는 가장 큰 t를 고른다 → 줄일 때도 늘릴 때도 쪽을 꽉 채운다.
 * wordpad2: 쪽을 세는 데 PDF 한 벌이 들어 비동기이고, 같은 설정은 한 번만 센다.
 */
export async function makeItFit(
  base: PageSetup,
  items: readonly FitItem[],
  target: number,
  pagesFor: (s: PageSetup) => Promise<number>,
): Promise<FitResult> {
  const counted = new Map<string, number>()
  const at = async (t: number) => {
    const setup = scaleSetup(base, items, t)
    const key = JSON.stringify(setup)
    const pages = counted.get(key) ?? (await pagesFor(setup))
    counted.set(key, pages)
    return { key, setup, pages }
  }
  let lo = 0.5 // 늘 target 이하
  let hi = 1.6
  let small = await at(lo)
  if (small.pages > target) return { kind: 'tooLong', pages: small.pages }
  let large = await at(hi)
  if (large.pages < target) return { kind: 'tooShort', pages: large.pages }
  if (large.pages === target) return { kind: 'ok', setup: large.setup, pages: large.pages }
  for (let i = 0; i < 14 && small.key !== large.key; i++) {
    const mid = (lo + hi) / 2
    const tried = await at(mid)
    if (tried.pages <= target) [lo, small] = [mid, tried]
    else [hi, large] = [mid, tried]
  }
  return { kind: 'ok', setup: small.setup, pages: small.pages }
}
