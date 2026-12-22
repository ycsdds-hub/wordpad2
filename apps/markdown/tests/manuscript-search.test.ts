// wordpad2 fork: find and replace in the files of closed chapters
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  MemoryStore,
  readMacros,
  readSnippets,
  writeMacros,
  type MacroStep,
  type SceneNode,
} from '@wordpad2/manuscript'
import { ClosedChapters, compileSteps } from '../src/renderer/manuscript/searchChapters'
import { loadSnapshots } from '../src/renderer/manuscript/tools'
import { saveTrackingPref } from '../src/renderer/manuscript/trackChanges'

const scene: SceneNode = { kind: 'scene', id: 'a', title: '장', file: 'scenes/a.md' } as SceneNode
const step = (query: string, replacement: string, more: Partial<MacroStep> = {}): MacroStep => ({
  query,
  replacement,
  regex: false,
  caseSensitive: false,
  wholeWord: false,
  ...more,
})
let store: MemoryStore
let closed: ClosedChapters
const made: ClosedChapters[] = []
afterAll(() => made.forEach((c) => c.destroy()))
beforeEach(() => {
  localStorage.clear()
  store = new MemoryStore()
  made.push((closed = new ClosedChapters(store)))
})
async function replaced(text: string, steps: MacroStep[]) {
  await store.write(scene.file, text)
  const n = await closed.replace(scene, compileSteps(steps), '전')
  return { n, text: await store.read(scene.file) }
}

describe('closed chapters', () => {
  it('writes only the paragraphs that change, and keeps the text before', async () => {
    // written as another program would: `*` lists, `__`, an extra blank line
    const odd = '* 하나\n* 둘\n\n\n__굵은__ 글\n'
    const text = `---\nkey: 철수\n---\n${odd}\n철수가 **철수**를 봤다. [철수](https://a.com/철수)\n`
    const { n, text: out } = await replaced(text, [step('철수', '영희')])
    expect(n).toBe(3)
    expect(out).toContain(`---\nkey: 철수\n---\n${odd}`)
    expect(out).toContain('영희가 **영희**를 봤다. [영희](https://a.com/')
    expect(out).not.toMatch(/a\.com\/영희/)
    expect((await loadSnapshots(store, scene)).map((s) => s.text)).toEqual([text])
  })
  it('leaves the file and the snapshots alone when nothing matches', async () => {
    const { n, text } = await replaced('* 글\n', [step('없다', 'x')])
    expect([n, text, [...store.files.keys()]]).toEqual([0, '* 글\n', [scene.file]])
  })
  it('keeps tracked changes: deleted text is not found', async () => {
    const { n, text } = await replaced('가 <del>나</del> <ins>나</ins>\n', [step('나', '다')])
    expect([n, text]).toEqual([1, '가 <del>나</del> <ins>다</ins>\n'])
  })
  it('records the replacement when change tracking is on', async () => {
    saveTrackingPref(true)
    expect((await replaced('가 나 다\n', [step('나', '라')])).text).toMatch(
      /^가 (<del>나<\/del><ins>라<\/ins>|<ins>라<\/ins><del>나<\/del>) 다\n$/,
    )
  })
  it('runs steps in turn, with groups and whole words', async () => {
    const steps = [
      step('(\\d+)원', '$1 won', { regex: true }),
      step('won', '원', { wholeWord: true }),
    ]
    expect((await replaced('5원 wonder\n', steps)).text).toBe('5 원 wonder\n')
    expect(() => compileSteps([step('(', '', { regex: true })])).toThrow('"("')
  })
  it('replaces one match only where its words still stand', async () => {
    await store.write(scene.file, '가 가\n')
    const steps = compileSteps([step('가', '나')])
    const [, second] = await closed.find(scene, steps[0]!.re)
    expect(await closed.replace(scene, steps, '전', second)).toBe(1)
    expect(await store.read(scene.file)).toBe('가 나\n')
    expect(await closed.replace(scene, steps, '전', second)).toBe(0)
  })
})

describe('replace sets', () => {
  it('are kept beside the snippets, as the old app writes them', async () => {
    const old = {
      format: 'wordpad-tools/1',
      snippets: [{ trigger: 'a', text: 'b' }],
      macros: [{ id: 'm', name: '묶음', steps: [step('a', 'b')] }],
    }
    await store.write('tools.json', JSON.stringify(old))
    const macros = await readMacros(store)
    expect(macros).toEqual(old.macros)
    await writeMacros(store, [...macros, { id: 'n', name: '둘', steps: [] }])
    expect((await readMacros(store)).map((m) => m.name)).toEqual(['묶음', '둘'])
    expect(await readSnippets(store)).toEqual(old.snippets)
  })
})
