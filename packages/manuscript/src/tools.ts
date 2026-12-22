// wordpad2 fork: ported from wordpad src/domain/tools.ts (same tools.json, so both apps share it)
import { z } from 'zod'
import type { ProjectStore } from './store'

/** a snippet: the trigger word, then Tab, becomes the text */
export type Snippet = { trigger: string; text: string }

export const TOOLS_FILE = 'tools.json'
const FORMAT = 'wordpad-tools/1'

// loose: what this app has no screen for (the old app's replace macros) is written back as it was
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

/** the snippet whose trigger is the last word before the cursor, and that word's length */
export function findSnippet(
  before: string,
  snippets: readonly Snippet[],
): { snippet: Snippet; length: number } | null {
  const word = before.split(/\s/).at(-1) ?? ''
  const snippet = word ? snippets.find((s) => s.trigger === word) : undefined
  return snippet ? { snippet, length: word.length } : null
}
