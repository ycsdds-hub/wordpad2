// wordpad2 fork: a calculation table (계산표) in Markdown is an ordinary table holding the computed
// values, right under a comment that keeps what was typed:
//   <!-- wp-calc {"v":1,"rows":[[1],[["=A1*2","2",""]]]} -->
//   | 1 |
//   | --- |
//   | 2 |
// In the editor the comment's JSON is the table's `calc` attribute.
import type { Editor, JSONContent, MarkdownToken, MarkdownTokenizer } from '@tiptap/core'
import { Table } from '@tiptap/extension-table'
import { closeHistory } from '@tiptap/pm/history'
import { TextSelection } from '@tiptap/pm/state'
import type { Node as PMNode } from '@tiptap/pm/model'
import { parseCalcSheet, sameText, shownText, type CalcSheet } from '@genoffice/ui/calc-sheet'

/** the blank line is what formatters such as Prettier put after a comment */
const COMMENT = /^<!-- wp-calc (\{.*\}) -->[ \t]*\n(?:[ \t]*\n)?/

/** "--" would end the comment early; in JSON it can only stand inside a string */
const commentOf = (calc: string): string =>
  `<!-- wp-calc ${calc.replace(/-(?=-)/g, '\\u002d')} -->\n`

export function calcTokenizer(base: MarkdownTokenizer): MarkdownTokenizer {
  const tokenize: MarkdownTokenizer['tokenize'] = function (this: unknown, src, tokens, lexer) {
    const comment = src.startsWith('<!-- wp-calc ') ? COMMENT.exec(src) : null
    if (!comment || !parseCalcSheet(comment[1]!))
      return base.tokenize.call(this, src, tokens, lexer)
    // a table ends at the first blank line; `base` answers only for tables marked reads wrongly
    const rest = src.slice(comment[0].length).split(/\n[ \t]*(?:\n|$)/, 1)[0]!
    const table = base.tokenize.call(this, rest, tokens, lexer) ?? lexer.blockTokens(rest)[0]
    if (table?.type !== 'table') return undefined
    return { ...table, raw: comment[0] + (table.raw ?? ''), calc: comment[1] }
  }
  return { ...base, tokenize }
}

export const CalcTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      calc: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const sheet = parseCalcSheet(el.getAttribute('data-wp-calc') ?? '')
          return sheet && JSON.stringify(sheet)
        },
        renderHTML: (attrs: { calc?: string | null }) =>
          attrs.calc ? { 'data-wp-calc': attrs.calc } : {},
      },
    }
  },
  parseMarkdown: (token, h) => {
    const node = Table.config.parseMarkdown!(token, h) as JSONContent
    const { calc } = token as MarkdownToken & { calc?: string }
    return calc ? { ...node, attrs: { ...node.attrs, calc } } : node
  },
})

export function withCalcComment(node: JSONContent, table: string): string {
  const calc = node.attrs?.calc as string | null | undefined
  return calc ? commentOf(calc) + table : table
}

/** the text of a table's cells, as withTextEdits reads it */
export function tableText(table: PMNode): string[][] {
  const rows: string[][] = []
  table.forEach((row) => {
    const cells: string[] = []
    row.forEach((cell) => {
      cells.push(cell.textBetween(0, cell.content.size, '\n', '\n'))
    })
    rows.push(cells)
  })
  return rows
}

/** the calculation table around a position */
export function calcTableAt(editor: Editor, pos: number): { pos: number; node: PMNode } | null {
  const $pos = editor.state.doc.resolve(pos)
  for (let d = $pos.depth; d > 0; d--) {
    const node = $pos.node(d)
    if (node.type.name === 'table') return node.attrs.calc ? { pos: $pos.before(d), node } : null
  }
  return null
}

/** the table showing `sheet`; a cell whose text stays keeps its formatting from `old` */
function buildTable(editor: Editor, sheet: CalcSheet, old: PMNode | null): PMNode {
  const { table, tableRow, tableHeader, tableCell, paragraph, hardBreak } = editor.schema.nodes
  const rows = sheet.rows.map((cells, r) =>
    tableRow!.create(
      null,
      cells.map((cell, c) => {
        const text = shownText(cell)
        const oldRow = old?.maybeChild(r)
        const before = oldRow?.maybeChild(c)
        // GFM aligns whole columns, so a new row takes the heading's alignment
        const align = (before ?? old?.firstChild?.maybeChild(c))?.attrs.align ?? null
        const type = r === 0 ? tableHeader! : tableCell!
        if (before && sameText(before.textBetween(0, before.content.size, '\n', '\n'), text))
          return type.create({ ...before.attrs }, before.content)
        const lines = text.trim().split(/\r?\n/)
        const inline = lines.flatMap((line, i) => [
          ...(i ? [hardBreak!.create()] : []),
          ...(line ? [editor.schema.text(line)] : []),
        ])
        return type.create({ align }, paragraph!.create(null, inline))
      }),
    ),
  )
  return table!.create({ calc: JSON.stringify(sheet) }, rows)
}

/**
 * Puts the sheet in the text as one undoable change: over the table the window was opened on
 * (`target`, found again if the text moved), or after the block with the cursor.
 */
export function putCalcTable(
  editor: Editor,
  sheet: CalcSheet,
  target: { pos: number; node: PMNode } | null,
): void {
  const { doc, selection } = editor.state
  const tr = closeHistory(editor.state.tr)
  let at: number | null = null
  if (target)
    doc.descendants((node, pos) => {
      if (node.type.name === 'table' && node.eq(target.node))
        if (at === null || Math.abs(pos - target.pos) < Math.abs(at - target.pos)) at = pos
    })
  if (sheet.rows.length === 0) {
    if (at !== null) editor.view.dispatch(tr.delete(at, at + target!.node.nodeSize))
    return
  }
  const table = buildTable(editor, sheet, at === null ? null : target!.node)
  if (at !== null) {
    tr.replaceWith(at, at + target!.node.nodeSize, table)
  } else {
    const { $from } = selection
    const block = $from.depth ? $from.node(1) : null
    const empty = block?.type.name === 'paragraph' && block.content.size === 0
    at = $from.depth ? (empty ? $from.before(1) : $from.after(1)) : selection.to
    tr.replaceWith(at, empty ? $from.after(1) : at, table)
    // somewhere to go on typing
    const end = at + table.nodeSize
    if (end >= tr.doc.content.size) tr.insert(end, editor.schema.nodes.paragraph!.create())
  }
  tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1), 1)).scrollIntoView()
  editor.view.dispatch(tr)
}
