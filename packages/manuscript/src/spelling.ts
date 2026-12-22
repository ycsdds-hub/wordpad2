// wordpad2 fork: which words of a chapter to spell-check, ported from wordpad src/editor/spellcheck.ts

/** runs of Hangul; English, digits and punctuation are left alone */
export function hangulWords(text: string): { word: string; from: number; to: number }[] {
  return [...text.matchAll(/[가-힣]+/g)].map((m) => ({
    word: m[0],
    from: m.index,
    to: m.index + m[0].length,
  }))
}

/** what may follow a name: 이/씨/님/들, then up to two particles (에게+는, 까지+도) */
const PARTICLE =
  '(?:은|는|이|가|을|를|의|에|에서|에게|에게서|께|께서|한테|한테서|와|과|랑|하고|로|으로|로서|으로서|로써|으로써|도|만|까지|부터|마저|조차|밖에|처럼|같이|보다|마다|나|든지|라도|라고|라는|라면|란|야|아|여|다|였다|었다|입니다)'
const AFTER_NAME = new RegExp(`^(?:이|씨|님|들)?${PARTICLE}{0,2}$`)

/** a word the writer added, alone or with particles behind it (김하늘 → 김하늘에게는) */
export function isMyWord(word: string, mine: readonly string[]): boolean {
  return mine.some((w) => w && word.startsWith(w) && AFTER_NAME.test(word.slice(w.length)))
}
