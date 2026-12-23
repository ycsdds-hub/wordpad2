// wordpad2 fork: joins the calculation table window (계산표) to the slides editor. The table on the
// slide is an ordinary one; the main process keeps the formulas beside its cells (setTableCalc).
import { useEffect, useState, type RefObject } from 'react'
import { CALC_OPEN_EVENT, calcText, CalcWindow } from '@genoffice/ui/calc'
import type { ActionCtx } from '../action-context'
import { batched } from '../history-batch'
import { useI18n } from '../i18n/locale'
import { insertTable } from '../insert-actions'
import { enqueueCellWrite } from '../table-actions'
import { calcRowsOf, readCalcRows, type OpenedCalc } from '@genoffice/ui/calc-sheet'

/** the insert dialog's own limit */
const MAX_SIDE = 75

interface Target {
  slideIndex: number
  /** null for a new table */
  table: (OpenedCalc & { sourceId: string }) | null
}

export function SlidesCalc({ ctxRef }: { ctxRef: RefObject<ActionCtx> }) {
  const { t, lang } = useI18n()
  const [target, setTarget] = useState<Target | null>(null)

  useEffect(() => {
    const open = async (doubleClick: boolean) => {
      const ctx = ctxRef.current
      if (!ctx.slide) return
      const { current, editingCell, selectedIds } = ctx
      const sourceId =
        editingCell?.sourceId ?? (selectedIds.length === 1 ? selectedIds[0] : undefined)
      if (doubleClick && !sourceId) return
      // text typed in a cell counts: read the table after it is written
      const read = () =>
        enqueueCellWrite(async () =>
          sourceId ? window.slidesApi.readTableCalc(current, sourceId) : null,
        )
      let rows = await read()
      if (doubleClick && !rows?.some((row) => row.some((cell) => cell.calc))) return
      if (editingCell) {
        ;(document.activeElement as HTMLElement | null)?.blur()
        rows = await read()
      }
      const table = sourceId && rows ? { sourceId, ...readCalcRows(rows) } : null
      setTarget((now) => now ?? { slideIndex: current, table })
    }
    const onOpen = () => void open(false)
    // the first click of the two already opened the cell for typing, so the canvas never sees both
    const onDoubleClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.('.stage-zoom-box')) void open(true)
    }
    window.addEventListener(CALC_OPEN_EVENT, onOpen)
    window.addEventListener('dblclick', onDoubleClick)
    return () => {
      window.removeEventListener(CALC_OPEN_EVENT, onOpen)
      window.removeEventListener('dblclick', onDoubleClick)
    }
  }, [ctxRef])

  if (!target) return null

  const put = async ({ slideIndex, table }: Target, sheet: OpenedCalc['sheet']) => {
    const ctx = ctxRef.current
    const now = table && (await window.slidesApi.readTableCalc(slideIndex, table.sourceId))
    // the slide can change behind the window (AI, undo): never write over something else
    const same = !!now && JSON.stringify(now) === JSON.stringify(table!.rows)
    const write = async (sourceId: string, rows: OpenedCalc['rows'] | null) => {
      const r = await window.slidesApi.setTableCalc({
        slideIndex,
        sourceId,
        rows: calcRowsOf(sheet, rows ? readCalcRows(rows).sheet : null),
      })
      if (!r) return ctx.setStatus(calcText(lang, 'calcFailed'))
      ctx.applySlide(slideIndex, r.slide)
      ctx.setSelectedIds([r.sourceId])
    }
    if (same) return write(table!.sourceId, now)
    await batched(async () => {
      const id = await insertTable(ctx, sheet.rows.length, sheet.rows[0]!.length)
      if (id) await write(id, null)
    })
  }

  return (
    <CalcWindow
      sheet={target.table?.sheet ?? null}
      lost={target.table?.lost}
      maxColumns={MAX_SIDE}
      maxRows={MAX_SIDE}
      cancelText={t('ribbonCancel')}
      lang={lang}
      onDone={(sheet) => {
        void put(target, sheet)
        setTarget(null)
      }}
      onCancel={() => setTarget(null)}
    />
  )
}
