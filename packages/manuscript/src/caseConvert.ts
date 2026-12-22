// Letter case and paragraph order (wordpad src/domain/caseConvert.ts, sortLines.ts; WordPerfect's
// Case Toggle and Sort). Hangul has no case and stays.
export type CaseMode = 'lower' | 'upper' | 'title' | 'toggle'

function titleCase(text: string, atWordStart: boolean): string {
  let start = atWordStart
  let out = ''
  for (const ch of text) {
    const letter = /[\p{L}\d']/u.test(ch)
    out += letter ? (start ? ch.toUpperCase() : ch.toLowerCase()) : ch
    start = !letter
  }
  return out
}

/** what the toggle does next: lower → upper → title → lower */
export function nextToggle(text: string): Exclude<CaseMode, 'toggle'> {
  if (text === text.toLowerCase()) return 'upper'
  if (text === text.toUpperCase()) return 'title'
  return 'lower'
}

/** atWordStart: the text begins a word (a word can go on from the piece before) */
export function convertCase(
  text: string,
  mode: Exclude<CaseMode, 'toggle'>,
  atWordStart = true,
): string {
  if (mode === 'lower') return text.toLowerCase()
  if (mode === 'upper') return text.toUpperCase()
  return titleCase(text, atWordStart)
}

export type SortMode = 'asc' | 'desc' | 'numAsc' | 'numDesc'

const collator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' })

/** the first number in the text; a text without one goes last */
function firstNumber(text: string): number {
  const m = /-?\d[\d,]*(?:\.\d+)?/.exec(text)
  return m ? Number.parseFloat(m[0].replaceAll(',', '')) : Number.POSITIVE_INFINITY
}

/** the texts' places in their new order; equal ones keep theirs */
export function sortOrder(texts: readonly string[], mode: SortMode): number[] {
  const byNumber = mode === 'numAsc' || mode === 'numDesc'
  const down = mode === 'desc' || mode === 'numDesc'
  const numbers = texts.map(firstNumber)
  return texts
    .map((_, i) => i)
    .sort((a, b) => {
      if (!byNumber) return collator.compare(texts[a]!.trim(), texts[b]!.trim()) * (down ? -1 : 1)
      const [x, y] = [numbers[a]!, numbers[b]!]
      if (x === y) return 0
      return x < y === (down && Number.isFinite(x) && Number.isFinite(y)) ? 1 : -1
    })
}
