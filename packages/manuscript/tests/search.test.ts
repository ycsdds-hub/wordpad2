import { describe, expect, it } from 'vitest'
import { compileQuery, expandReplacement, findInText, type SearchOptions } from '../src/search'

const plain: SearchOptions = { regex: false, caseSensitive: false, wholeWord: false }
const re = (text: string, o: Partial<SearchOptions> = {}) => {
  const c = compileQuery(text, { ...plain, ...o })
  if (!c.ok) throw new Error(c.error)
  return c.re
}
const spans = (text: string, r: RegExp) =>
  findInText(text, r).map((m) => text.slice(m.start, m.end))

describe('compileQuery', () => {
  it('보통 찾기는 정규식 기호를 글자 그대로 찾는다', () => {
    expect(spans('값은 (a.b)*2 이다', re('(a.b)*'))).toEqual(['(a.b)*'])
  })
  it('대소문자: 기본은 구분하지 않고, 켜면 구분한다', () => {
    expect(spans('Word word WORD', re('word'))).toHaveLength(3)
    expect(spans('Word word WORD', re('word', { caseSensitive: true }))).toEqual(['word'])
  })
  it('단어 단위: 한글 단어 경계도 지킨다', () => {
    expect(spans('사과 사과나무 풋사과', re('사과', { wholeWord: true }))).toEqual(['사과'])
    expect(spans('cat concat cat.', re('cat', { wholeWord: true }))).toEqual(['cat', 'cat'])
  })
  it('정규식 문법 오류는 이유와 함께 거부한다', () => {
    const c = compileQuery('(', { ...plain, regex: true })
    expect(c.ok).toBe(false)
  })
  it('빈 검색어는 거부한다', () => {
    expect(compileQuery('', plain).ok).toBe(false)
  })
})

describe('findInText', () => {
  it('빈 일치는 건너뛰고 멈추지 않는다', () => {
    expect(spans('aXbX', re('X*', { regex: true }))).toEqual(['X', 'X'])
  })
  it('한글 조합 글자를 그대로 찾는다', () => {
    expect(findInText('한글 한글', re('한글')).map((m) => m.start)).toEqual([0, 3])
  })
})

describe('expandReplacement', () => {
  const first = (text: string, r: RegExp) => findInText(text, r)[0]!.groups
  it('정규식: $1, $<이름>, $&, $$ 를 바꾼다', () => {
    const r = re('(?<성>김)(\\S+)', { regex: true })
    expect(expandReplacement(first('김철수', r), '$2 $<성> [$&] $$', true)).toBe(
      '철수 김 [김철수] $',
    )
  })
  it('보통 바꾸기는 $ 를 글자 그대로 쓴다', () => {
    expect(expandReplacement(first('가격', re('가격')), '$1 원', false)).toBe('$1 원')
  })
  it('없는 그룹 번호는 글자 그대로 남긴다', () => {
    expect(expandReplacement(first('ab', re('(a)b', { regex: true })), '$9', true)).toBe('$9')
  })
})

describe('정규식 호환', () => {
  it('u 플래그에서 거부되는 흔한 정규식도 쓸 수 있다 (단어 단위가 아닐 때)', () => {
    const c = compileQuery(String.raw`\d+\-\d+`, { ...plain, regex: true })
    expect(c.ok).toBe(true)
    if (c.ok) expect(spans('전화 010-1234', c.re)).toEqual(['010-1234'])
  })
})
