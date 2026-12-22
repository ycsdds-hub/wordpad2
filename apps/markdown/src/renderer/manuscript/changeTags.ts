// wordpad2 fork: tracked changes in the chapter file, `<ins>` and `<del>` like the old wordpad app
import type { JSONContent } from '@tiptap/core'
import type { InlineToken } from '../editor/inlineTokens'

export const TRACK_INSERT = 'trackInsert'
export const TRACK_DELETE = 'trackDelete'

/**
 * Only a manuscript chapter reads the tags as tracked changes: elsewhere `<del>` is a strikethrough.
 * The load path sets it, before the text is parsed.
 */
let chapterPath: string | null = null
let reading = false
export const setChapterPath = (path: string): void => void (chapterPath = path)
export const readChangeTagsOf = (path: string | null): void =>
  void (reading = path !== null && path === chapterPath)

/** read text as a chapter's whatever document is open (the export reads them all) */
export function withChangeTags(run: () => void): void {
  const was = reading
  reading = true
  try {
    run()
  } finally {
    reading = was
  }
}

const OPEN = /^<(ins|del)>$/i
const rawOf = (token: InlineToken) => (token.type === 'html' ? (token.raw ?? token.text ?? '') : '')

/** `<ins>…</ins>` among sibling tokens becomes one token the mark reads back */
export function changeSpans(tokens: InlineToken[]): InlineToken[] {
  if (!reading) return tokens
  const out: InlineToken[] = []
  for (let i = 0; i < tokens.length; i++) {
    const tag = OPEN.exec(rawOf(tokens[i]!).trim())?.[1]!.toLowerCase()
    const close = tag
      ? tokens.findIndex((t, j) => j > i && rawOf(t).trim().toLowerCase() === `</${tag}>`)
      : -1
    if (close < 0) {
      out.push(tokens[i]!)
      continue
    }
    const type = tag === 'ins' ? TRACK_INSERT : TRACK_DELETE
    out.push({ type, tokens: tokens.slice(i + 1, close) })
    i = close
  }
  return out
}

const markOf = (node: JSONContent) =>
  node.marks?.find((m) => m.type === TRACK_INSERT || m.type === TRACK_DELETE)?.type

function hasChange(node: JSONContent): boolean {
  return markOf(node) !== undefined || (node.content?.some(hasChange) ?? false)
}

/**
 * The serializer moves the spaces at the ends of a mark out of it, and writes no mark on a picture.
 * So the tags' places go through it as characters the document does not use, in place of the marks.
 */
export function serializeWithTags(doc: JSONContent, serialize: (d: JSONContent) => string): string {
  if (!hasChange(doc)) return serialize(doc)
  const used = JSON.stringify(doc)
  const free: string[] = []
  for (let code = 0xe000; free.length < 4; code++) {
    const char = String.fromCharCode(code)
    if (!used.includes(char)) free.push(char)
  }
  const [ins, insEnd, del, delEnd] = free as [string, string, string, string]
  const place = (node: JSONContent): JSONContent => {
    if (!node.content) return node
    const content: JSONContent[] = []
    let open: string | undefined
    const turnTo = (next: string | undefined) => {
      if (next === open) return
      if (open) content.push({ type: 'text', text: open === TRACK_INSERT ? insEnd : delEnd })
      if (next) content.push({ type: 'text', text: next === TRACK_INSERT ? ins : del })
      open = next
    }
    for (const child of node.content) {
      const mark = markOf(child)
      turnTo(mark)
      content.push(
        mark ? { ...child, marks: child.marks!.filter((m) => m.type !== mark) } : place(child),
      )
    }
    turnTo(undefined)
    return { ...node, content }
  }
  return serialize(place(doc))
    .replaceAll(ins, '<ins>')
    .replaceAll(insEnd, '</ins>')
    .replaceAll(del, '<del>')
    .replaceAll(delEnd, '</del>')
}
