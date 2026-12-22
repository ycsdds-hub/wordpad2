// wordpad2 fork: autocorrect while typing, ported from wordpad src/domain/quickCorrect.ts
export type QuickCorrectPrefs = {
  on: boolean
  /** first English letter of a sentence */
  sentenceCaps: boolean
  /** THe → The */
  twoCaps: boolean
  /** two spaces between words → one */
  doubleSpace: boolean
  /** wrong word → right word */
  entries: readonly (readonly [string, string])[]
}

/** symbols, and Korean words that are wrong in every sense (표준국어대사전) */
const DEFAULT_ENTRIES: QuickCorrectPrefs['entries'] = [
  ['(c)', '©'],
  ['(r)', '®'],
  ['(tm)', '™'],
  ['-->', '→'],
  ['<--', '←'],
  ['=>', '⇒'],
  ['...', '…'],
  ['됬다', '됐다'],
  ['됬어', '됐어'],
  ['몇일', '며칠'],
  ['어떻해', '어떡해'],
  ['왠만하면', '웬만하면'],
  ['금새', '금세'],
  ['희안하다', '희한하다'],
  ['역활', '역할'],
  ['설겆이', '설거지'],
  ['오랫만에', '오랜만에'],
  ['teh', 'the'],
  ['adn', 'and'],
]

export const DEFAULT_QUICK_CORRECT: QuickCorrectPrefs = {
  on: true,
  sentenceCaps: false,
  twoCaps: true,
  doubleSpace: false,
  entries: DEFAULT_ENTRIES,
}

/** typing one of these ends the word before it */
const WORD_END = /^[\s.,!?;:)\]」』"'’”]$/

/**
 * What to change in `before` (the paragraph up to the cursor) now that `typed` ends its last word;
 * null = nothing. An empty change at the end means: drop the typed space.
 */
export function quickCorrect(
  before: string,
  typed: string,
  prefs: QuickCorrectPrefs,
): { from: number; to: number; text: string } | null {
  if (!prefs.on || !WORD_END.test(typed)) return null
  if (prefs.doubleSpace && typed === ' ' && /\S $/.test(before))
    return { from: before.length, to: before.length, text: '' }
  const word = /\S+$/.exec(before)?.[0]
  if (!word) return null
  const from = before.length - word.length
  const right = (wrong: string) => prefs.entries.find(([w]) => w === wrong)?.[1]
  const whole = right(word)
  if (whole !== undefined) return { from, to: before.length, text: whole }
  // the word with punctuation already behind it ("됬다." and now a space)
  const core = word.replace(/[.,!?;:]+$/, '')
  const cored = core && core !== word ? right(core) : undefined
  if (cored !== undefined) return { from, to: from + core.length, text: cored }
  if (prefs.twoCaps && /^[A-Z]{2}[a-z]{2,}$/.test(word))
    return { from, to: before.length, text: word[0] + word.slice(1).toLowerCase() }
  if (prefs.sentenceCaps && /^[a-z]/.test(word) && /(^|[.!?]\s+)\s*$/.test(before.slice(0, from)))
    return { from, to: from + 1, text: word[0]!.toUpperCase() }
  return null
}

/** the stored settings; whatever is missing or wrong takes its default */
export function parseQuickCorrect(text: string | null): QuickCorrectPrefs {
  let raw: Partial<Record<keyof QuickCorrectPrefs, unknown>> | null = null
  try {
    raw = JSON.parse(text ?? 'null')
  } catch {
    /* defaults */
  }
  if (typeof raw !== 'object' || raw === null) return DEFAULT_QUICK_CORRECT
  const flag = (k: 'on' | 'sentenceCaps' | 'twoCaps' | 'doubleSpace') =>
    typeof raw[k] === 'boolean' ? raw[k] : DEFAULT_QUICK_CORRECT[k]
  return {
    on: flag('on'),
    sentenceCaps: flag('sentenceCaps'),
    twoCaps: flag('twoCaps'),
    doubleSpace: flag('doubleSpace'),
    entries: Array.isArray(raw.entries)
      ? raw.entries.filter(
          (e): e is [string, string] =>
            Array.isArray(e) &&
            typeof e[0] === 'string' &&
            !!e[0].trim() &&
            typeof e[1] === 'string',
        )
      : DEFAULT_ENTRIES,
  }
}
