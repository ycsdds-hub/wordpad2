// wordpad2 fork: find and replace over the manuscript's chapters, ported from wordpad
// src/editor/search.ts and macros.ts. The open chapter is searched and changed in the editor
// (Ctrl+Z works); a closed one in its file, where only the paragraphs that change are written anew.
import { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as PMNode } from '@tiptap/pm/model'
import type { Transaction } from '@tiptap/pm/state'
import {
  compileQuery,
  expandReplacement,
  findInText,
  type MacroStep,
  type ProjectStore,
  type SceneNode,
} from '@wordpad2/manuscript'
import { buildExtensions } from '../editor/extensions'
import { parseDocText, stripLegacyFencedDivs } from '../markdown/docText'
import { serializeMarkdown } from '../markdown/roundtripSerializer'
import { buildSourceMap, spliceMarkdown } from '../markdown/sourceSplice'
import { TRACK_DELETE, withChangeTags } from './changeTags'
import { takeSnapshot } from './tools'
import { trackChangesPlugin, trackingPref } from './trackChanges'

export interface Match {
  from: number
  to: number
  before: string
  text: string
  after: string
  groups: RegExpExecArray
}

// what is no letter (a line break, a picture, a tracked deletion) holds its places with this
const GAP = '\ufffc'
const CONTEXT = 30

/** matches lie within one paragraph */
export function findInDoc(doc: PMNode, re: RegExp): Match[] {
  const out: Match[] = []
  doc.descendants((block, pos) => {
    if (!block.isTextblock) return true
    let text = ''
    block.forEach((node) => {
      const live = node.isText && !node.marks.some((m) => m.type.name === TRACK_DELETE)
      text += live ? node.text! : GAP.repeat(node.nodeSize)
    })
    const readable = (from: number, to: number) => text.slice(from, to).replaceAll(GAP, ' ')
    for (const m of findInText(text, re)) {
      // "." and the like can match a gap; what is there is not text to replace
      if (m.groups[0].includes(GAP)) continue
      out.push({
        from: pos + 1 + m.start,
        to: pos + 1 + m.end,
        before: readable(Math.max(0, m.start - CONTEXT), m.start),
        text: m.groups[0],
        after: readable(m.end, m.end + CONTEXT),
        groups: m.groups,
      })
    }
    return false
  })
  return out
}

export type Step = { re: RegExp; replacement: string; regex: boolean }

/** throws, naming the step, before anything is changed */
export function compileSteps(steps: readonly MacroStep[]): Step[] {
  return steps.map((step) => {
    const made = compileQuery(step.query, step)
    if (!made.ok) throw new Error(`"${step.query}": ${made.error}`)
    return { re: made.re, replacement: step.replacement, regex: step.regex }
  })
}

function put(tr: Transaction, m: Match, step: Step): void {
  const text = expandReplacement(m.groups, step.replacement, step.regex)
  // the new text looks like the first letter it replaces
  if (text)
    tr.replaceWith(m.from, m.to, tr.doc.type.schema.text(text, tr.doc.nodeAt(m.from)!.marks))
  else tr.delete(m.from, m.to)
}

/** the steps one after the other in one transaction: one Ctrl+Z takes them all back */
export function replaceIn(editor: Editor, steps: readonly Step[], only?: Match): number {
  const tr = closeHistory(editor.state.tr)
  let count = 0
  for (const step of steps) {
    const found = findInDoc(tr.doc, step.re).filter(
      (m) => !only || (m.from === only.from && m.text === only.text),
    )
    for (const m of found.reverse()) put(tr, m, step)
    count += found.length
  }
  if (count) editor.view.dispatch(tr)
  return count
}

/** an editor without a screen, for the chapters that are not open */
export class ClosedChapters {
  private readonly editor = new Editor({
    extensions: buildExtensions({
      slashController: {
        onOpen: () => {},
        onUpdate: () => {},
        onKeyDown: () => false,
        onClose: () => {},
      },
      slashItems: () => [],
    }),
  })
  constructor(private readonly store: ProjectStore) {}

  private async read(scene: SceneNode) {
    const raw = await this.store.read(scene.file)
    if (raw === null) throw new Error(scene.title)
    const envelope = parseDocText(raw)
    const body = stripLegacyFencedDivs(envelope.body)
    withChangeTags(() => this.editor.commands.setContent(body, { contentType: 'markdown' }))
    return { raw, envelope, body }
  }

  async find(scene: SceneNode, re: RegExp): Promise<Match[]> {
    await this.read(scene)
    return findInDoc(this.editor.state.doc, re)
  }

  /** the text before is kept as a snapshot, since Ctrl+Z does not reach a closed chapter */
  async replace(
    scene: SceneNode,
    steps: readonly Step[],
    snapshotName: string,
    only?: Match,
  ): Promise<number> {
    const { raw, envelope, body } = await this.read(scene)
    const { editor } = this
    const map = buildSourceMap(editor, editor.state.doc, body)
    const plugin = trackingPref() ? trackChangesPlugin() : null
    if (plugin) editor.registerPlugin(plugin)
    let count: number
    try {
      count = replaceIn(editor, steps, only)
    } finally {
      if (plugin) editor.unregisterPlugin(plugin.spec.key!)
    }
    if (!count) return 0
    const { doc } = editor.state
    const text = serializeMarkdown(envelope, doc, () =>
      map ? spliceMarkdown(editor, doc, map) : editor.getMarkdown(),
    )
    if (text === raw) return count
    await takeSnapshot(this.store, scene, snapshotName, true)
    await this.store.write(scene.file, text)
    return count
  }

  destroy(): void {
    this.editor.destroy()
  }
}
