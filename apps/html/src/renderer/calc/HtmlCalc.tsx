// wordpad2 fork: joins the calculation table window (계산표) to the HTML editor
import { useEffect, useRef, useState } from 'react'
import { CALC_OPEN_EVENT, CalcWindow } from '@genoffice/ui/calc'
import { insertOp } from '../document/insert-presets'
import type { HtmlOp } from '../document/ops'
import type { ParseMap } from '../document/parse-map'
import { useI18n } from '../i18n/locale'
import { calcTableOps, newCalcTableHtml, readCalcTable, type CalcTable } from './calcTable'

interface Props {
  getText: () => string
  getMap: () => ParseMap
  /** writes what the panels still hold into the source */
  flush: () => void
  selectedSid: () => number | null
  canEdit: () => boolean
  run: (ops: HtmlOp[], follow: 'reselect' | 'inserted') => boolean
  onNoBody: () => void
}

export function HtmlCalc(props: Props) {
  const { t, lang } = useI18n()
  const [target, setTarget] = useState<{ table: CalcTable | null } | null>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    // the ribbon asks for the selected element; a double click in the page names its cell
    const open = (e: Event) => {
      const { getText, getMap, flush, selectedSid, canEdit } = latest.current
      if (!canEdit()) return
      flush()
      const clicked = (e as CustomEvent<number | undefined>).detail
      const sid = clicked ?? selectedSid()
      const table = sid === null ? null : readCalcTable(getText(), getMap(), sid)
      // a double click on a table that cannot be a sheet must not start a new one
      if (clicked !== undefined && !table) return
      setTarget((now) => now ?? { table })
    }
    window.addEventListener(CALC_OPEN_EVENT, open)
    return () => window.removeEventListener(CALC_OPEN_EVENT, open)
  }, [])

  if (!target) return null
  return (
    <CalcWindow
      sheet={target.table?.sheet ?? null}
      lost={target.table?.lost}
      cancelText={t('cancel')}
      lang={lang}
      onDone={(sheet) => {
        const text = props.getText()
        const map = props.getMap()
        const now = target.table && readCalcTable(text, map, target.table.sid)
        // the page can change behind the window (AI, a reload): never write over something else
        if (now && now.source === target.table!.source) {
          const ops = calcTableOps(text, map, now, sheet)
          if (ops.length) props.run(ops, 'reselect')
        } else {
          const sid = props.selectedSid()
          const selected = sid === null ? undefined : map.bySid.get(sid)
          const op = insertOp(map, selected, newCalcTableHtml(sheet))
          if (op) props.run([op], 'inserted')
          else props.onNoBody()
        }
        setTarget(null)
      }}
      onCancel={() => setTarget(null)}
    />
  )
}
