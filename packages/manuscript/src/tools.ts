// wordpad2 fork: ported from wordpad src/domain/tools.ts (same tools.json, so both apps share it)
import { z } from 'zod'
import type { ProjectStore } from './store'

/** a snippet: the trigger word, then Tab, becomes the text */
export type Snippet = { trigger: string; text: string }

export const TOOLS_FILE = 'tools.json'
const FORMAT = 'wordpad-tools/1'

const step = z.looseObject({
  query: z.string(),
  replacement: z.string(),
  regex: z.boolean().catch(false),
  caseSensitive: z.boolean().catch(false),
  wholeWord: z.boolean().catch(false),
})
const macro = z.looseObject({ id: z.string(), name: z.string(), steps: z.array(step) })
/** one find and replace, and a named set of them run one after the other */
export type MacroStep = z.infer<typeof step>
export type Macro = z.infer<typeof macro>

// loose: what this app does not know is written back as it was
const schema = z.looseObject({
  format: z.literal(FORMAT),
  snippets: z.array(z.looseObject({ trigger: z.string(), text: z.string() })),
})
type ToolsFile = z.infer<typeof schema>

/** throws when the file is there but cannot be read: it must not be written over then */
async function readTools(store: ProjectStore): Promise<ToolsFile> {
  const text = await store.read(TOOLS_FILE)
  if (text === null) return { format: FORMAT, snippets: [], macros: [] }
  return schema.parse(JSON.parse(text))
}

export async function readSnippets(store: ProjectStore): Promise<Snippet[]> {
  return (await readTools(store)).snippets
}

export async function writeSnippets(
  store: ProjectStore,
  snippets: readonly Snippet[],
): Promise<void> {
  const tools = await readTools(store)
  await store.write(
    TOOLS_FILE,
    JSON.stringify({ ...tools, snippets: [...snippets] }, null, 2) + '\n',
  )
}

export async function readMacros(store: ProjectStore): Promise<Macro[]> {
  return z.array(macro).parse((await readTools(store)).macros ?? [])
}

export async function writeMacros(store: ProjectStore, macros: readonly Macro[]): Promise<void> {
  const tools = await readTools(store)
  await store.write(TOOLS_FILE, JSON.stringify({ ...tools, macros: [...macros] }, null, 2) + '\n')
}

/** the snippet whose trigger is the last word before the cursor, and that word's length */
export function findSnippet(
  before: string,
  snippets: readonly Snippet[],
): { snippet: Snippet; length: number } | null {
  const word = before.split(/\s/).at(-1) ?? ''
  const snippet = word ? snippets.find((s) => s.trigger === word) : undefined
  return snippet ? { snippet, length: word.length } : null
}
