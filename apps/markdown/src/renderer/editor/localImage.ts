import type { JSONContent } from '@tiptap/core'
import { Image } from '@tiptap/extension-image'
import { Link } from '@tiptap/extension-link'
import { Paragraph } from '@tiptap/extension-paragraph'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { clipboardPictureIsRendering } from '@genoffice/ui/clipboard-picture'
import { MAX_PASTED_IMAGE_BYTES } from '../../shared/ipc'
import { t } from '../i18n/locale'
import { showToast } from '../components/toast-bus'
import { imageDisplay, parseLayers } from '@wordpad2/manuscript' // wordpad2 fork
import { getImageHostConfig } from '../imageHostCache'

/** Directory of the open .md file; relative image paths resolve against it for display */
let imageBaseDir: string | null = null

export function setImageBaseDir(dir: string | null): void {
  imageBaseDir = dir
}

/**
 * wordpad2 fork: a manuscript chapter lives in scenes/ but its pictures are
 * written relative to the manuscript folder (assets/…); while one is open this
 * folder wins over the file's own directory.
 */
let imageBaseOverride: string | null = null

export function setImageBaseOverride(dir: string | null): void {
  imageBaseOverride = dir
}

const baseDirNow = (): string | null => imageBaseOverride ?? imageBaseDir

/**
 * wordpad2 fork: a picture redrawn in the paint window keeps its file name, so its address
 * gets a redraw number (?v=N; the md-asset handler reads only the path) and is fetched anew.
 */
const imageVersions = new Map<string, number>()
export function bumpImageVersion(src: string): void {
  imageVersions.set(src, (imageVersions.get(src) ?? 0) + 1)
}
export function shownImageSrc(src: string, baseDir: string | null = baseDirNow()): string {
  const url = resolveImageSrc(src, baseDir)
  const v = imageVersions.get(src)
  return v && url.startsWith('md-asset://') ? `${url}?v=${v}` : url
}

/**
 * Directory of a file path for resolving relative image sources. A file at
 * the filesystem root ("/note.md") resolves to "/" so its sibling images
 * keep working; paths without a separator have no directory to take.
 */

export function dirOf(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  if (i > 0) return path.slice(0, i)
  if (i === 0) return path.slice(0, 1)
  return path
}

/**
 * Map an authored image src to a displayable URL. Markdown keeps the authored
 * value (usually a path relative to the .md file); the editor DOM loads it via
 * the main process's md-asset:// handler — a plain file:// subresource would be
 * blocked when the renderer page itself is served over http (dev server).
 */
/** renderer-local: double-click on a picture asks App to open the viewer */
export const VIEW_IMAGE_EVENT = 'markdown-view-image'

export function resolveImageSrc(src: string, baseDir: string | null = baseDirNow()): string {
  if (!src) return src
  // ':' is legal in URL path segments (RFC 3986) — restore it after encoding so
  // Windows drive prefixes stay `C:` instead of the `C%3A` Chromium rejects
  const encodeSegment = (seg: string) => encodeURIComponent(seg).replace(/%3A/gi, ':')
  const toAssetUrl = (path: string) =>
    `md-asset://${path.startsWith('/') ? '' : '/'}${path.replace(/\\/g, '/').split('/').map(encodeSegment).join('/')}`
  // a Windows drive path would also match the URL-scheme regex — check it first
  if (src.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(src)) return toAssetUrl(src)
  if (/^[a-z][a-z0-9+.-]*:/i.test(src)) return src
  if (!baseDir) return src
  return toAssetUrl(`${baseDir.replace(/\\/g, '/').replace(/\/$/, '')}/${src}`)
}

// A lone `%` (a file named `100%.png`) makes decodeURIComponent throw; such a
// path is kept as it is.
function decodePath(path: string): string {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

/**
 * Reverse of {@link resolveImageSrc}: map a display URL (md-asset://) back to
 * the authored path so DOM-parsed content (copy/paste inside the editor) never
 * bakes display URLs into the stored document / serialized markdown.
 */
export function unresolveImageSrc(src: string, baseDir: string | null = baseDirNow()): string {
  if (!src.startsWith('md-asset://')) return src
  // Reuse the guarded decoder: a lone `%` (e.g. in a file named `100%.png`)
  // throws a URIError from decodeURIComponent, and parseHTML calls this for
  // every md-asset img, so the throw would break paste/document load.
  // wordpad2 fork: drop the redraw number (?v=N) the paint window adds
  let path = decodePath(src.slice('md-asset://'.length).replace(/\?v=\d+$/, ''))
  // Windows drive paths were prefixed with '/' to form a valid URL path
  if (/^\/[a-zA-Z]:\//.test(path)) path = path.slice(1)
  if (baseDir) {
    const base = `${baseDir.replace(/\\/g, '/').replace(/\/$/, '')}/`
    if (path.startsWith(base)) return path.slice(base.length)
  }
  return path
}

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
}

/**
 * wordpad2 fork: while a manuscript chapter is open, its pasted and dropped pictures go to the
 * manuscript's assets/ (and assets.json) instead; `pos` is where a drop landed.
 */
type ChapterPictures = (files: File[], pos?: number) => void
let chapterPictures: ChapterPictures | null = null
export function setChapterPictureHandler(handler: ChapterPictures | null): void {
  chapterPictures = handler
}

/** wordpad2 fork: opens a picture that carries a spreadsheet, and calls `view` for any other */
type SheetPictureOpener = (pos: number, node: PMNode, view: () => void) => void
let openSheetPicture: SheetPictureOpener | null = null
export function setSheetPictureOpener(opener: SheetPictureOpener | null): void {
  openSheetPicture = opener
}

const pictureFilesIn = (data: DataTransfer | null): File[] =>
  Array.from(data?.files ?? []).filter((f) => f.type.startsWith('image/'))

function imageFileIn(data: DataTransfer | null): File | null {
  for (const file of data?.files ?? []) {
    if (EXT_BY_MIME[file.type]) return file
  }
  return null
}

async function persistAndInsert(
  editor: import('@tiptap/core').Editor,
  file: File,
  pos: number,
): Promise<void> {
  if (file.size > MAX_PASTED_IMAGE_BYTES) {
    showToast(t('imageTooLarge', { mb: Math.round(MAX_PASTED_IMAGE_BYTES / 1024 / 1024) }), 'error')
    return
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  const base64 = btoa(binary)
  const alt = file.name.replace(/\.[a-z0-9]+$/i, '')
  // a configured image host gets the paste first (genoffice#388); the local
  // assets/ copy is the fallback when it is disabled or the upload fails, so
  // the note stays self-contained even offline
  const host = await getImageHostConfig()
  if (host) {
    const up = await window.markdownApi.uploadImage({
      base64,
      ext: EXT_BY_MIME[file.type]!,
      name: file.name,
    })
    if (up.ok && up.url) {
      editor
        .chain()
        .focus()
        .insertContentAt(pos, { type: 'image', attrs: { src: up.url, alt } })
        .run()
      return
    }
    showToast(t('imageHostFallback', { error: up.error ?? '' }), 'error')
  }
  const rel = await window.markdownApi.saveImage({ base64, ext: EXT_BY_MIME[file.type]! })
  // untitled documents have no assets/ directory yet — tell the user to save first
  if (!rel) {
    showToast(t('imageNeedsSavedDocument'), 'error')
    return
  }
  editor
    .chain()
    .focus()
    .insertContentAt(pos, { type: 'image', attrs: { src: rel, alt } })
    .run()
}

const attr = (value: unknown) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

function imageMarkdown(attrs: JSONContent['attrs']): string {
  const src = String(attrs?.src ?? '')
  const alt = String(attrs?.alt ?? '')
  const title = String(attrs?.title ?? '')
  const escapedAlt = alt.replace(/[\\[\]]/g, '\\$&')
  const destination = /[\s()<>\\"]/u.test(src) ? `<${src.replace(/[\\<>]/g, '\\$&')}>` : src
  const titleText = title ? ` ${JSON.stringify(title)}` : ''
  // markdown has no image size syntax; a sized picture keeps its HTML form
  if (attrs?.width != null || attrs?.height != null) {
    const parts = [`src="${attr(src)}"`]
    if (alt) parts.push(`alt="${attr(alt)}"`)
    if (title) parts.push(`title="${attr(title)}"`)
    if (attrs.width != null) parts.push(`width="${attr(attrs.width)}"`)
    if (attrs.height != null) parts.push(`height="${attr(attrs.height)}"`)
    return `<img ${parts.join(' ')} />`
  }
  return `![${escapedAlt}](${destination}${titleText})`
}

/**
 * Inline image node (markdown places `![alt](src)` inside paragraphs, headings,
 * list items and table cells next to text; a block node there makes the
 * document invalid and ProseMirror drops the image on the next re-parse). The
 * DOM src is display-resolved while the stored attribute (and therefore the
 * serialized markdown) keeps the authored path untouched. Pasted / dropped
 * image files are persisted into `assets/` beside the file.
 */
export const LocalImage = Image.extend({
  addOptions() {
    return { ...this.parent!(), inline: true }
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      // resolved at the attribute level so the renderer displays the
      // md-asset:// URL while the stored value keeps the authored path
      src: {
        default: null,
        parseHTML: (element) => unresolveImageSrc(element.getAttribute('src') ?? ''),
        renderHTML: (attrs) => ({ src: shownImageSrc(String(attrs.src ?? '')) }), // wordpad2 fork
      },
      // wordpad2 fork: the wordpad name `name|width|wrap` sizes and places the picture
      alt: {
        default: null,
        parseHTML: (element) => element.getAttribute('alt'),
        renderHTML: (attrs) => {
          const alt = attrs.alt == null ? null : String(attrs.alt)
          const shown = imageDisplay(alt)
          return {
            alt,
            ...(shown.wrap ? { 'data-wrap': shown.wrap } : {}),
            ...(shown.width ? { style: `width: ${shown.width}px` } : {}),
          }
        },
      },
      // wordpad2 fork: a merged picture's record of its originals (`wp-layers …`) is no tooltip
      title: {
        default: null,
        parseHTML: (element) => element.getAttribute('title'),
        renderHTML: (attrs) =>
          attrs.title == null || parseLayers(String(attrs.title))
            ? {}
            : { title: String(attrs.title) },
      },
    }
  },

  // the serializer only emits marks around text nodes, so a badge-style
  // `[![alt](src)](href)` has to wrap itself
  renderMarkdown: (node) => {
    const image = imageMarkdown(node.attrs)
    const link = node.marks?.find((mark) => mark.type === 'link')
    if (!link) return image
    const href = String(link.attrs?.href ?? '')
    const title = String(link.attrs?.title ?? '')
    return title ? `[${image}](${href} "${title}")` : `[${image}](${href})`
  },

  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        key: new PluginKey('localImageUpload'),
        props: {
          handleDoubleClickOn(_view, _pos, node, nodePos, event) {
            if (node.type.name !== 'image') return false
            const src = (event.target as HTMLImageElement | null)?.currentSrc
            if (!src) return false
            const view = () =>
              window.dispatchEvent(new CustomEvent(VIEW_IMAGE_EVENT, { detail: { src } }))
            // wordpad2 fork: a spreadsheet's picture opens the spreadsheet
            if (openSheetPicture) openSheetPicture(nodePos, node, view)
            else view()
            return true
          },
          handlePaste(view, event) {
            const data = event.clipboardData
            // a spreadsheet copy's picture is a rendering of its table: paste the table
            if (
              data &&
              clipboardPictureIsRendering(data.getData('text/html'), data.getData('text/plain'))
            )
              return false
            // wordpad2 fork: a manuscript chapter keeps its pictures in the manuscript
            const chapterFiles = chapterPictures ? pictureFilesIn(data) : []
            if (chapterPictures && chapterFiles.length) {
              chapterPictures(chapterFiles)
              return true
            }
            const file = imageFileIn(data)
            if (!file) return false
            void persistAndInsert(editor, file, view.state.selection.from)
            return true
          },
          handleDrop(view, event, _slice, moved) {
            if (moved) return false
            // wordpad2 fork: a manuscript chapter keeps its pictures in the manuscript
            const chapterFiles = chapterPictures ? pictureFilesIn(event.dataTransfer) : []
            if (chapterPictures && chapterFiles.length) {
              chapterPictures(
                chapterFiles,
                view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos,
              )
              return true
            }
            const file = imageFileIn(event.dataTransfer)
            if (!file) return false
            const pos =
              view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ??
              view.state.selection.from
            void persistAndInsert(editor, file, pos)
            return true
          },
        },
      }),
    ]
  },
})

function markImages(
  content: JSONContent[],
  mark: { type: string; attrs: JSONContent['attrs'] },
): JSONContent[] {
  return content.map((node) => {
    if (node.type === 'image') return { ...node, marks: [...(node.marks ?? []), mark] }
    if (node.content) return { ...node, content: markImages(node.content, mark) }
    return node
  })
}

/** Link whose markdown parse also marks the images it wraps (the manager only marks text) */
export const ImageAwareLink = Link.extend({
  parseMarkdown: (token, helpers) => {
    const attrs = { href: token.href, title: token.title || null }
    const content = markImages(helpers.parseInline(token.tokens || []), { type: 'link', attrs })
    return helpers.applyMark('link', content, attrs)
  },
})

/** Paragraph whose markdown parse keeps a lone image inside it (the stock one lifts it out as a block) */
export const ImageParagraph = Paragraph.extend({
  parseMarkdown: (token, helpers) => {
    const parsed = Paragraph.config.parseMarkdown!(token, helpers)
    return Array.isArray(parsed) ? helpers.createNode('paragraph', undefined, parsed) : parsed
  },
})
