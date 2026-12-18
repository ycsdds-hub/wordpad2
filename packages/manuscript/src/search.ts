/** 찾기/바꾸기의 순수 부분: 검색어 만들기, 글자에서 찾기, 바꿀 글 만들기. */

export type SearchOptions = { regex: boolean; caseSensitive: boolean; wholeWord: boolean }
export type Compiled = { ok: true; re: RegExp } | { ok: false; error: string }
export type TextMatch = { start: number; end: number; groups: RegExpExecArray }

// u 모드에서 escape해도 되는 기호만 (SyntaxCharacter와 /).
const escapeRegex = (s: string) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')

// 단어 글자: 한글을 포함한 모든 문자·숫자·밑줄. \b는 ASCII만 알아서 한글 단어 경계를 못 잡는다.
const WORD_BEFORE = '(?<![\\p{L}\\p{N}_])'
const WORD_AFTER = '(?![\\p{L}\\p{N}_])'

export function compileQuery(text: string, o: SearchOptions): Compiled {
  if (!text) return { ok: false, error: '검색어가 비어 있음' }
  const body = o.regex ? text : escapeRegex(text)
  const source = o.wholeWord ? `${WORD_BEFORE}(?:${body})${WORD_AFTER}` : body
  // u 플래그는 단어 단위의 \p{L}에만 필요하다. 다른 때 붙이면 `\-` 같은 흔한 정규식이 문법 오류가 된다.
  const flags = `g${o.caseSensitive ? '' : 'i'}${o.wholeWord ? 'u' : ''}`
  try {
    return { ok: true, re: new RegExp(source, flags) }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/** text에서 re(전역)로 찾은 것들. 빈 일치는 건너뛴다. */
export function findInText(text: string, re: RegExp): TextMatch[] {
  const out: TextMatch[] = []
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
  for (let m = r.exec(text); m; m = r.exec(text)) {
    if (m[0] === '') {
      r.lastIndex += (text.codePointAt(m.index) ?? 0) > 0xffff ? 2 : 1
      continue
    }
    out.push({ start: m.index, end: m.index + m[0].length, groups: m })
  }
  return out
}

/** 바꿀 글. 정규식이면 $$, $&, $1~$99, $<이름>을 바꾸고, 없는 그룹은 글자 그대로 둔다. */
export function expandReplacement(m: RegExpExecArray, replacement: string, regex: boolean): string {
  if (!regex) return replacement
  return replacement.replace(
    /\$(\$|&|<([^>]+)>|(\d{1,2}))/g,
    (whole, token: string, name?: string, num?: string) => {
      if (token === '$') return '$'
      if (token === '&') return m[0]
      if (name !== undefined) return m.groups && name in m.groups ? (m.groups[name] ?? '') : whole
      if (num !== undefined) {
        const n = Number(num)
        if (n >= 1 && n < m.length) return m[n] ?? ''
        // $12처럼 두 자리가 없으면 $1 + "2"
        const one = Number(num[0])
        if (num.length === 2 && one >= 1 && one < m.length) return (m[one] ?? '') + num[1]
      }
      return whole
    },
  )
}
