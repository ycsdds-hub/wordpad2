import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PAGE_SETUP,
  PAPERS,
  fillTemplate,
  pageNumberText,
  pageSize,
  parsePageSetup,
  printCss,
} from '../src/pageSetup'

describe('쪽 설정 (내보내기)', () => {
  it('기본값: A4 세로, 여백 25/20mm, 아래 가운데 쪽 번호, 부마다 새 쪽', () => {
    expect(DEFAULT_PAGE_SETUP).toMatchObject({
      paper: 'A4',
      landscape: false,
      pageNumber: 'dash',
      newPageFor: 'part',
      titlePage: false,
      toc: false,
    })
    expect(PAPERS.A4).toEqual({ w: 210, h: 297 })
  })

  it('가로면 너비·높이가 바뀐다', () => {
    expect(pageSize({ ...DEFAULT_PAGE_SETUP, paper: 'A5', landscape: true })).toEqual({
      w: 210,
      h: 148,
    })
  })

  it('깨지거나 모르는 값은 기본값, 아는 값만 남긴다', () => {
    expect(parsePageSetup(undefined)).toEqual(DEFAULT_PAGE_SETUP)
    expect(parsePageSetup('엉망')).toEqual(DEFAULT_PAGE_SETUP)
    const p = parsePageSetup({
      paper: 'B5',
      margin: { top: 30, bottom: -5, left: 20, right: 20 },
      header: '{제목}',
      pageNumber: 'eh',
    })
    expect(p.paper).toBe('B5')
    expect(p.margin).toEqual({
      top: 30,
      bottom: DEFAULT_PAGE_SETUP.margin.bottom,
      left: 20,
      right: 20,
    })
    expect(p.header).toBe('{제목}')
    expect(p.pageNumber).toBe(DEFAULT_PAGE_SETUP.pageNumber)
  })

  it('머리글 틀: {제목}을 원고 제목으로', () => {
    expect(fillTemplate('{제목} — 초고', '바다')).toBe('바다 — 초고')
  })

  it('쪽 번호 모양', () => {
    expect(pageNumberText('plain', '3', '10')).toBe('3')
    expect(pageNumberText('dash', '3', '10')).toBe('- 3 -')
    expect(pageNumberText('ofTotal', '3', '10')).toBe('3 / 10')
    expect(pageNumberText('none', '3', '10')).toBe('')
  })

  it('인쇄 CSS: 용지·여백·머리글·쪽 번호, 표지 쪽엔 머리글 없음', () => {
    const css = printCss(
      { ...DEFAULT_PAGE_SETUP, header: '{제목}', titlePage: true, pageNumber: 'ofTotal' },
      '바다',
    )
    expect(css).toContain('size: 210mm 297mm')
    expect(css).toContain('margin: 19.5mm 19.5mm 19.5mm 19.5mm') // 기본 여백 = 글자 5자 (2026-12-07)
    expect(css).toContain('@top-center { content: "바다"')
    expect(css).toContain('@bottom-center { content: counter(page) " / " counter(pages)')
    expect(css).toMatch(/@page :first \{[^}]*@top-center \{ content: none/)
  })

  it('단(WordPerfect Columns): 기본 1단, 1~3만, 2단 이상이면 장 본문을 단으로 나누는 CSS', () => {
    expect(DEFAULT_PAGE_SETUP.columns).toBe(1)
    expect(parsePageSetup({ columns: 3 }).columns).toBe(3)
    expect(parsePageSetup({ columns: 7 }).columns).toBe(1)
    expect(parsePageSetup({ columns: 1.5 }).columns).toBe(1)
    expect(printCss(DEFAULT_PAGE_SETUP, 't')).not.toContain('column-count')
    const css = printCss({ ...DEFAULT_PAGE_SETUP, columns: 2 }, 't')
    expect(css).toMatch(/\.print-scene \{ column-count: 2; column-gap: [\d.]+mm; \}/)
  })

  it('인쇄 CSS: 따옴표·역슬래시가 든 제목도 CSS를 깨지 않는다', () => {
    const css = printCss({ ...DEFAULT_PAGE_SETUP, header: '"{제목}"' }, 'a\\b"c')
    expect(css).toContain('content: "\\"a\\\\b\\"c\\""')
  })
})

describe('wordpad.json의 pageSetup', () => {
  const base = { format: 'wordpad/1', title: 't', tree: [] }
  it('없으면 필드가 생기지 않고, 있으면 그대로 왕복', async () => {
    const { parseManifest, serializeManifest } = await import('../src/manifest')
    const r0 = parseManifest(JSON.stringify(base))
    expect(r0.ok && 'pageSetup' in r0.manifest).toBe(false)
    const ps = { ...DEFAULT_PAGE_SETUP, paper: 'A5', toc: true }
    const r = parseManifest(JSON.stringify({ ...base, pageSetup: ps }))
    expect(r.ok && r.manifest.pageSetup).toEqual(ps)
    if (r.ok) expect(JSON.parse(serializeManifest(r.manifest)).pageSetup).toEqual(ps)
  })
  it('쪽 설정이 깨져도 원고는 열린다', async () => {
    const { parseManifest } = await import('../src/manifest')
    const r = parseManifest(JSON.stringify({ ...base, pageSetup: { paper: 3, margin: 'x' } }))
    expect(r.ok && r.manifest.pageSetup).toEqual(DEFAULT_PAGE_SETUP)
  })
})
