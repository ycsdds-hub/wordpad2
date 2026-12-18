/** 글자 수. chars = 공백 포함(한국어 원고 관례), noSpace = 공백 뺀 수. 코드포인트 단위(이모지 한 글자). */
export type Count = { chars: number; noSpace: number }

export const ZERO: Count = { chars: 0, noSpace: 0 }

export function countText(text: string): Count {
  // 코드포인트 수 (for...of는 서로게이트 쌍을 한 글자로 센다)
  const points = (t: string) => {
    let n = 0
    for (const _ of t) n++
    return n
  }
  return { chars: points(text), noSpace: points(text.replace(/\s+/g, '')) }
}

export const sameCount = (a: Count, b: Count) => a.chars === b.chars && a.noSpace === b.noSpace

export function sumCounts(cs: Iterable<Count>): Count {
  let chars = 0
  let noSpace = 0
  for (const c of cs) {
    chars += c.chars
    noSpace += c.noSpace
  }
  return { chars, noSpace }
}

/** 목표 대비 0~1. 목표가 없거나 0이면 null. */
export function goalProgress(value: number, target: number | undefined): number | null {
  if (!target || target <= 0) return null
  return Math.min(1, value / target)
}

/** 글자 수 창 (Word "단어 개수"): 글자(공백 포함·뺌), 단어(띄어쓰기 단위 = 어절), 문단, 200자 원고지 매수 */
export type DocStats = Count & { words: number; paragraphs: number; manuscriptPages: number }

/** paragraphs = 글 줄(문단·제목·목록 항목)마다 글 하나 */
export function docStats(paragraphs: readonly string[]): DocStats {
  const nonEmpty = paragraphs.filter((p) => p.trim())
  const c = sumCounts(nonEmpty.map(countText))
  const words = nonEmpty.reduce((n, p) => n + p.trim().split(/\s+/).length, 0)
  return { ...c, words, paragraphs: nonEmpty.length, manuscriptPages: Math.ceil(c.chars / 200) }
}
