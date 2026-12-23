// wordpad2 fork: joins the calculation table window (계산표) to the Hangul editor. The editor lives
// in a frame; its plugin (calc-table.mjs) reads and writes the table.
import { useEffect, useRef, useState } from 'react'
import { calcText, CalcWindow } from '@genoffice/ui/calc'
import {
  CALC_OPEN_EVENT,
  type CalcOpen,
  type CalcSave,
} from '../../../studio-plugin/calc-table.mjs'
import type { Lang } from '@genoffice/i18n'
import { calcRowsOf, readCalcRows, type OpenedCalc } from './calcRows'

interface Props {
  /** the editor's window once a document is open */
  frame: Window | null
  bridge: {
    installCalcTable: (label: string) => Promise<unknown>
    saveCalcTable: (request: CalcSave) => Promise<{ ok: boolean }>
  }
  lang: Lang
  cancelText: string
  onFailed: (text: string) => void
}

export function HwpCalc({ frame, bridge, lang, cancelText, onFailed }: Props) {
  const [target, setTarget] = useState<(CalcOpen & { opened: OpenedCalc | null }) | null>(null)
  const saving = useRef(false)

  useEffect(() => {
    if (!frame) return
    void bridge.installCalcTable(calcText(lang, 'insertCalc')).catch(() => {})
    const open = (event: Event) => {
      const detail = (event as CustomEvent<CalcOpen>).detail
      const opened = detail.rows && readCalcRows(detail.rows)
      // a double click on a table that cannot be a sheet must not start a new one
      if (detail.clicked && !opened) return
      setTarget(
        (now) =>
          now ?? (opened ? { ...detail, opened } : { ...detail, table: null, rows: null, opened }),
      )
    }
    frame.addEventListener(CALC_OPEN_EVENT, open)
    return () => {
      frame.removeEventListener(CALC_OPEN_EVENT, open)
      setTarget(null)
    }
  }, [frame, bridge, lang])

  if (!target) return null
  const close = () => {
    setTarget(null)
    frame?.focus()
  }
  return (
    <CalcWindow
      sheet={target.opened?.sheet ?? null}
      lost={target.opened?.lost}
      cancelText={cancelText}
      lang={lang}
      maxColumns={63}
      onDone={(sheet) => {
        if (saving.current) return
        saving.current = true
        const { table, at, rows } = target
        bridge
          .saveCalcTable({
            table,
            at,
            rows: calcRowsOf(sheet, target.opened),
            source: JSON.stringify(rows),
          })
          .then(
            (done) => done.ok || onFailed(calcText(lang, 'calcFailed')),
            () => onFailed(calcText(lang, 'calcFailed')),
          )
          .finally(() => {
            saving.current = false
            close()
          })
      }}
      onCancel={close}
    />
  )
}
