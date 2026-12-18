import { describe, expect, it } from 'vitest'
import { imageAlt, imageDisplay, parseImageAlt } from '../src/imageAlt'

describe('the wordpad picture name: `name|width|wrap`', () => {
  it('reads the name, the width and the wrap', () => {
    expect(parseImageAlt('고양이|320')).toEqual({ name: '고양이', width: 320, wrap: 'inline' })
    expect(parseImageAlt('고양이')).toEqual({ name: '고양이', width: null, wrap: 'inline' })
    expect(parseImageAlt(null)).toEqual({ name: '', width: null, wrap: 'inline' })
    expect(parseImageAlt('그림판|446|with-text')).toEqual({
      name: '그림판',
      width: 446,
      wrap: 'with-text',
    })
    expect(parseImageAlt('그림|square-left')).toEqual({
      name: '그림',
      width: null,
      wrap: 'square-left',
    })
  })

  it('keeps an unknown last part as part of the name', () => {
    expect(parseImageAlt('a|wobbly')).toEqual({ name: 'a|wobbly', width: null, wrap: 'inline' })
  })

  it('writes it back, cleaning the characters the syntax uses', () => {
    expect(imageAlt('고양이', 320.4)).toBe('고양이|320')
    expect(imageAlt('a]b|c', null)).toBe('a b c')
    expect(imageAlt('그림판', 446, 'with-text')).toBe('그림판|446|with-text')
    expect(imageAlt('그림', null, 'front')).toBe('그림|front')
  })

  it('round-trips what it reads', () => {
    for (const alt of ['고양이|320', '그림판|446|with-text', '그림|top-bottom', '그림']) {
      const p = parseImageAlt(alt)
      expect(imageAlt(p.name, p.width, p.wrap)).toBe(alt)
    }
  })

  it('gives what the editor shows: the width in pixels and the wrap, or nothing', () => {
    expect(imageDisplay('그림판|446|with-text')).toEqual({ width: 446, wrap: 'with-text' })
    expect(imageDisplay('고양이|320')).toEqual({ width: 320, wrap: null })
    expect(imageDisplay('고양이')).toEqual({ width: null, wrap: null })
    expect(imageDisplay('')).toEqual({ width: null, wrap: null })
  })
})
