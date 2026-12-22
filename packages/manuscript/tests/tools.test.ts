// wordpad2 fork: snippets in tools.json and autocorrect rules
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_QUICK_CORRECT as P,
  MemoryStore,
  TOOLS_FILE,
  findSnippet,
  parseQuickCorrect,
  quickCorrect,
  readSnippets,
  writeSnippets,
} from '../src'

describe('tools.json', () => {
  it('is empty when missing, and keeps what the old app put beside the snippets', async () => {
    const store = new MemoryStore()
    expect(await readSnippets(store)).toEqual([])
    const macros = [{ id: 'm', name: '묶음', steps: [] }]
    store.files.set(
      TOOLS_FILE,
      JSON.stringify({ format: 'wordpad-tools/1', snippets: [], macros, later: 1 }),
    )
    await writeSnippets(store, [{ trigger: ';주', text: '주인공' }])
    expect(JSON.parse(store.files.get(TOOLS_FILE)!)).toEqual({
      format: 'wordpad-tools/1',
      snippets: [{ trigger: ';주', text: '주인공' }],
      macros,
      later: 1,
    })
  })

  it.each(['not json', '{"format":"wordpad-tools/2","snippets":[]}'])(
    'does not write over a file it cannot read: %s',
    async (text) => {
      const store = new MemoryStore()
      store.files.set(TOOLS_FILE, text)
      await expect(writeSnippets(store, [])).rejects.toThrow()
      expect(store.files.get(TOOLS_FILE)).toBe(text)
    },
  )

  it('finds the last word only', () => {
    const list = [{ trigger: ';주', text: '주인공' }]
    expect(findSnippet('그때 ;주', list)?.length).toBe(2)
    expect(findSnippet('그때;주', list)).toBeNull()
    expect(findSnippet(';주 ', list)).toBeNull()
  })
})

describe('autocorrect', () => {
  const run = (before: string, typed: string, prefs = P) => {
    const c = quickCorrect(before, typed, prefs)
    return c && before.slice(0, c.from) + c.text + before.slice(c.to)
  }
  it.each([
    ['오늘 됬다', ' ', '오늘 됐다'],
    ['오늘 됬다', '.', '오늘 됐다'],
    ['오늘 됬다.', ' ', '오늘 됐다.'],
    ['음...', ' ', null],
    ['음 ...', ' ', '음 …'],
    ['THis', ' ', 'This'],
    ['USA', ' ', null],
    ['됬다', '가', null],
    ['hello', ' ', null],
  ])('%s + "%s"', (before, typed, after) => expect(run(before, typed)).toBe(after))

  it('follows its switches', () => {
    expect(run('됬다', ' ', { ...P, on: false })).toBeNull()
    expect(run('끝. next', ' ', { ...P, sentenceCaps: true })).toBe('끝. Next')
    expect(quickCorrect('가 ', ' ', { ...P, doubleSpace: true })).toEqual({
      from: 2,
      to: 2,
      text: '',
    })
  })

  it('reads damaged settings as the defaults', () => {
    expect(parseQuickCorrect(null)).toEqual(P)
    expect(parseQuickCorrect('{')).toEqual(P)
    expect(parseQuickCorrect('{"on":false,"entries":[["a","b"],["",""],3]}')).toEqual({
      ...P,
      on: false,
      entries: [['a', 'b']],
    })
  })
})
