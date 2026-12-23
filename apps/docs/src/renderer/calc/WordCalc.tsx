// wordpad2 fork: joins the calculation table window (계산표) to the Word editor
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { CALC_OPEN_EVENT, CalcWindow } from '@genoffice/ui/calc'
import { MAX_TABLE_COLS } from '../components/ribbon-tabs'
import { useI18n } from '../i18n/locale'
import { isOdtSession } from '../odt-gate'
import { hasCalcField, putCalcTable, readCalcTable, tableAround, type CalcTable } from './calcTable'

export function WordCalc({ editor }: { editor: Editor | null }) {
  const { t, lang } = useI18n()
  const [target, setTarget] = useState<{ table: CalcTable | null } | null>(null)

  useEffect(() => {
    if (!editor) return
    // ODT keeps no formula fields
    const allowed = () => editor.isEditable && !isOdtSession()
    const open = () => {
      if (!allowed()) return
      const table = tableAround(editor.state, editor.state.selection.from)
      setTarget((now) => now ?? { table: table && readCalcTable(table.node) ? table : null })
    }
    const onDoubleClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('td, th')
      if (!el || !editor.view.dom.contains(el) || !allowed()) return
      const table = tableAround(editor.state, editor.view.posAtDOM(el, 0))
      if (!table || !hasCalcField(table.node) || !readCalcTable(table.node)) return
      e.preventDefault()
      setTarget({ table })
    }
    window.addEventListener(CALC_OPEN_EVENT, open)
    window.addEventListener('dblclick', onDoubleClick)
    return () => {
      window.removeEventListener(CALC_OPEN_EVENT, open)
      window.removeEventListener('dblclick', onDoubleClick)
    }
  }, [editor])

  const opened = useMemo(() => target?.table && readCalcTable(target.table.node), [target])

  const close = useCallback(() => {
    setTarget(null)
    editor?.commands.focus()
  }, [editor])

  if (!editor || !target) return null
  return (
    <CalcWindow
      sheet={opened?.sheet ?? null}
      lost={opened?.lost}
      maxColumns={MAX_TABLE_COLS}
      cancelText={t('appCancel')}
      lang={lang}
      onDone={(sheet) => {
        if (!editor.isDestroyed) {
          const { table } = target
          // the document can change behind the window (AI, a reload): never write over something else
          const same = table && editor.state.doc.nodeAt(table.pos)?.eq(table.node)
          editor.view.dispatch(closeHistory(editor.state.tr))
          editor.view.dispatch(
            putCalcTable(editor.state, sheet, same ? table : null).scrollIntoView(),
          )
        }
        close()
      }}
      onCancel={close}
    />
  )
}
