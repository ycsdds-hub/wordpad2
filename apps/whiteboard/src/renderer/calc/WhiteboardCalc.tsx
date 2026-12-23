// wordpad2 fork: joins the calculation table window (계산표) to the whiteboard. The table is an
// ordinary one; its formulas stay beside it on the object (setTableCalc).
import { useEffect, useState } from 'react'
import type { BoardObject, TableProps } from '@genoffice/whiteboard-engine'
import { CALC_OPEN_EVENT, calcText, CalcWindow } from '@genoffice/ui/calc'
import { calcRowsOf, readCalcRows, type OpenedCalc } from '@genoffice/ui/calc-sheet'
import type { WhiteboardSession } from '../document/session'
import { richTextPlain } from '../export/render-svg'
import { useI18n } from '../i18n/locale'

/** opens the table `id` as a sheet, or an empty sheet for a new table */
export const openTableCalc = (id: string | null): void => {
  window.dispatchEvent(new CustomEvent(CALC_OPEN_EVENT, { detail: id }))
}

export function readBoardCalc(object: BoardObject): OpenedCalc {
  const { rowIds, colIds, cells } = object.props as unknown as TableProps
  const kept = object.wpCalc as Record<string, unknown> | undefined
  return readCalcRows(
    rowIds.map((row) =>
      colIds.map((col) => {
        const calc = kept?.[`${row}:${col}`]
        return {
          text: richTextPlain(cells[`${row}:${col}`]),
          calc: typeof calc === 'string' ? calc : null,
        }
      }),
    ),
  )
}

interface Props {
  session: WhiteboardSession
  onFailed: (text: string) => void
}

export function WhiteboardCalc({ session, onFailed }: Props) {
  const { t, lang } = useI18n()
  const [target, setTarget] = useState<{ id: string | null; opened: OpenedCalc | null } | null>(
    null,
  )

  useEffect(() => {
    const open = (event: Event) => {
      const id = (event as CustomEvent<string | null>).detail
      const object = session.getDocument().objects.find((o) => o.id === id)
      setTarget((now) => now ?? { id, opened: object ? readBoardCalc(object) : null })
    }
    window.addEventListener(CALC_OPEN_EVENT, open)
    return () => window.removeEventListener(CALC_OPEN_EVENT, open)
  }, [session])

  if (!target) return null
  return (
    <CalcWindow
      sheet={target.opened?.sheet ?? null}
      lost={target.opened?.lost}
      cancelText={t('btnCancel')}
      lang={lang}
      maxRows={100}
      maxColumns={50}
      onDone={(sheet) => {
        const rows = calcRowsOf(sheet, target.opened?.sheet ?? null)
        if (!session.setTableCalc(target.id, rows)) onFailed(calcText(lang, 'calcFailed'))
        setTarget(null)
      }}
      onCancel={() => setTarget(null)}
    />
  )
}
