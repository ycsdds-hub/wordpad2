// wordpad2 fork: the studio's font lists offer only the fonts the host allows
import { afterEach, describe, expect, it } from 'vitest'

import { fontKey, fontOffered, loadOfferedFonts, resetOfferedFonts } from '../studio-plugin/pc-fonts.mjs'

afterEach(() => resetOfferedFonts())

describe('offered fonts', () => {
  it('offers what the host names, by any spacing or case', async () => {
    await loadOfferedFonts(async () => ['Malgun Gothic', '맑은 고딕', 'NanumGothic'])
    expect(fontOffered('맑은 고딕')).toBe(true)
    expect(fontOffered('malgungothic')).toBe(true)
    expect(fontOffered('Nanum Gothic')).toBe(true)
    expect(fontOffered('함초롬바탕')).toBe(false)
  })

  it('offers nothing when the host cannot answer', async () => {
    await loadOfferedFonts(async () => {
      throw new Error('no answer')
    })
    expect(fontOffered('Arial')).toBe(false)
  })

  it('offers every font without a host', async () => {
    await loadOfferedFonts(null)
    expect(fontOffered('함초롬바탕')).toBe(true)
  })

  it('normalizes like the main process', () => {
    expect(fontKey(' Noto Sans-KR_x ')).toBe('notosanskrx')
  })
})
