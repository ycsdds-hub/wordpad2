// wordpad2 fork: joins the calculation table window to the Markdown editor: opening on a double
// click or from the ribbon and the slash menu, and putting the result in the text
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { calcTableAt, putCalcTable, tableText } from '../editor/calcTable'
import { useI18n } from '../i18n/locale'
import { CalcWindow } from './CalcWindow'
import { CALC_OPEN_EVENT } from './openCalc'
import { MAX_CALC_CELLS, parseCalcSheet, withTextEdits } from './calcSheet'

interface CalcTarget {
  table: { pos: number; node: PMNode } | null
}

function isDark(): boolean {
  const theme = document.documentElement.getAttribute('data-theme')
  return theme ? theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function MarkdownCalc({ editor }: { editor: Editor | null }) {
  const { t, lang } = useI18n()
  const [target, setTarget] = useState<CalcTarget | null>(null)

  useEffect(() => {
    if (!editor) return
    const open = () => {
      if (!editor.isEditable) return
      // with the cursor in a calculation table, that table is what is meant
      setTarget((now) => now ?? { table: calcTableAt(editor, editor.state.selection.from) })
    }
    const onDoubleClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('table[data-wp-calc] :is(td, th)')
      if (!el || !editor.isEditable || !editor.view.dom.contains(el)) return
      const table = calcTableAt(editor, editor.view.posAtDOM(el, 0))
      if (!table) return
      e.preventDefault()
      setTarget({ table })
    }
    // on the window: the editor's own element is replaced when it is mounted
    window.addEventListener(CALC_OPEN_EVENT, open)
    window.addEventListener('dblclick', onDoubleClick)
    return () => {
      window.removeEventListener(CALC_OPEN_EVENT, open)
      window.removeEventListener('dblclick', onDoubleClick)
    }
  }, [editor])

  const opened = useMemo(() => {
    const node = target?.table?.node
    const kept = node ? parseCalcSheet(node.attrs.calc as string) : null
    return node && kept ? { kept, ...withTextEdits(kept, tableText(node)) } : null
  }, [target])

  const close = useCallback(() => {
    setTarget(null)
    editor?.commands.focus()
  }, [editor])

  if (!editor || !target) return null
  return (
    <CalcWindow
      sheet={opened?.sheet ?? null}
      kept={opened?.kept}
      notice={
        opened?.lost.length ? t('calcFormulasLost', { cells: opened.lost.join(', ') }) : undefined
      }
      texts={{
        title: t('insertCalc'),
        done: t('calcDone'),
        cancel: t('redactCancel'),
        loading: t('calcLoading'),
        failed: t('calcFailed'),
        tooLarge: t('calcTooLarge', { n: MAX_CALC_CELLS }),
        format: t('calcFormat'),
        general: t('calcFormatGeneral'),
        openKept: t('calcOpenKept'),
      }}
      lang={lang}
      dark={isDark()}
      onDone={(sheet) => {
        if (!editor.isDestroyed) putCalcTable(editor, sheet, target.table)
        close()
      }}
      onCancel={close}
    />
  )
}
