/**
 * The wordpad picture name: `![name|width|wrap](assets/file)`. Width and wrap
 * are written only when set (Obsidian's `name|width`, plus the Word-style text
 * wrap), so a plain markdown picture stays plain.
 */

/**
 * How a picture sits with the text (Word "wrap text"). inline = the default (the
 * picture takes its own line); with-text = in the line like a letter; square /
 * tight left or right = the text flows around it; top-bottom = centred, text
 * above and below; behind / front = over or under the text.
 */
export const WRAPS = [
  'inline',
  'with-text',
  'square-left',
  'square-right',
  'tight-left',
  'tight-right',
  'top-bottom',
  'behind',
  'front',
] as const
export type ImageWrap = (typeof WRAPS)[number]
export const isWrap = (s: unknown): s is ImageWrap =>
  typeof s === 'string' && (WRAPS as readonly string[]).includes(s)

export interface ImageAlt {
  name: string
  width: number | null
  wrap: ImageWrap
}

export function parseImageAlt(alt: string | null | undefined): ImageAlt {
  let s = alt ?? ''
  let wrap: ImageWrap = 'inline'
  const w = /\|([a-z-]+)$/.exec(s)
  if (w && isWrap(w[1]) && w[1] !== 'inline') {
    wrap = w[1]
    s = s.slice(0, w.index)
  }
  const m = /^(.*)\|(\d+)$/.exec(s)
  if (m) return { name: m[1] ?? '', width: Number(m[2]), wrap }
  return wrap === 'inline' ? { name: alt ?? '', width: null, wrap } : { name: s, width: null, wrap }
}

export function imageAlt(name: string, width: number | null, wrap: ImageWrap = 'inline'): string {
  // "]" and "|" would be read as the syntax, so they leave the name
  const clean = name.replace(/[\]|[\\]/g, ' ').trim()
  return [clean, width ? String(Math.round(width)) : '', wrap === 'inline' ? '' : wrap]
    .filter((x, i) => i === 0 || x)
    .join('|')
}

/** What the editor shows for a picture name: its width in pixels and its wrap (null = as the editor does) */
export function imageDisplay(alt: string | null | undefined): {
  width: number | null
  wrap: ImageWrap | null
} {
  const p = parseImageAlt(alt)
  return { width: p.width, wrap: p.wrap === 'inline' ? null : p.wrap }
}
