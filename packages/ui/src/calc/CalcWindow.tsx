// wordpad2 fork: the calculation table window (계산표). It takes a sheet and hands one back; where the
// sheet comes from and goes to is the caller's (MarkdownCalc.tsx, WordCalc.tsx).
import { useEffect, useRef, useState } from 'react'
import type { Lang } from '@genoffice/i18n'
import type { CalcEngine } from './calcEngine'
import { MAX_CALC_CELLS, type CalcSheet } from './calcSheet'
import { calcText } from './strings'
import './calc.css'

/** the sample shown in the list is the name of the format */
const FORMATS: [sample: string, pattern: string][] = [
  ['1,234', '#,##0'],
  ['1,234.00', '#,##0.00'],
  ['12%', '0%'],
  ['12.3%', '0.0%'],
]

function isDark(): boolean {
  const theme = document.documentElement.getAttribute('data-theme')
  return theme ? theme === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function CalcWindow(props: {
  sheet: CalcSheet | null
  /** the formulas the text's own edits replaced; `kept` is the sheet from before them, if there is one */
  lost?: string[]
  kept?: CalcSheet
  /** most columns the document's tables can have */
  maxColumns?: number
  maxRows?: number
  cancelText: string
  lang: Lang
  onDone: (sheet: CalcSheet) => void
  onCancel: () => void
}) {
  const { lang, onCancel } = props
  const [dark] = useState(isDark)
  const [sheet, setSheet] = useState(props.sheet)
  const [lost, setLost] = useState(props.lost ?? [])
  const [state, setState] = useState<'loading' | 'ready' | 'busy' | 'failed'>('loading')
  const [problem, setProblem] = useState('')
  const host = useRef<HTMLDivElement>(null)
  const engine = useRef<CalcEngine | null>(null)

  useEffect(() => {
    // a holder of its own for each start: Univer keeps drawing in it until it is disposed
    const holder = document.createElement('div')
    holder.className = 'wp-calc-holder'
    host.current!.append(holder)
    let gone = false
    setState('loading')
    void import('./calcEngine')
      .then((m) => (gone ? null : m.startCalcEngine(holder, sheet, { lang, dark })))
      .then((started) => {
        if (gone) started?.dispose()
        else if (started) {
          engine.current = started
          setState('ready')
        }
      })
      .catch((err: unknown) => {
        console.error('[wordpad2] calculation table not started:', err)
        if (!gone) setState('failed')
      })
    return () => {
      gone = true
      const old = engine.current
      engine.current = null
      // Univer unmounts a React root of its own, which React forbids while it is rendering
      setTimeout(() => {
        old?.dispose()
        holder.remove()
      })
    }
  }, [sheet, lang, dark])

  const done = async () => {
    if (!engine.current) return
    setState('busy')
    setProblem('')
    try {
      const result = await engine.current.read()
      const width = result.rows[0]?.length ?? 0
      // shortcut: too many columns or rows gets the message about cells; give it its own words if anyone meets it
      if (
        result.rows.length * width > MAX_CALC_CELLS ||
        width > (props.maxColumns ?? Infinity) ||
        result.rows.length > (props.maxRows ?? Infinity)
      ) {
        setProblem(calcText(lang, 'calcTooLarge', { n: MAX_CALC_CELLS }))
        setState('ready')
      } else props.onDone(result)
    } catch (err) {
      console.error('[wordpad2] calculation table not read:', err)
      setProblem(calcText(lang, 'calcFailed'))
      setState('ready')
    }
  }

  const title = calcText(lang, 'insertCalc')
  const format = calcText(lang, 'calcFormat')
  return (
    <div className="wp-calc-backdrop">
      <div className="wp-calc" role="dialog" aria-modal="true" aria-label={title}>
        <div className="wp-calc-head">
          <span className="wp-calc-title">{title}</span>
          <select
            aria-label={format}
            title={format}
            value=""
            disabled={state !== 'ready'}
            onChange={(e) => engine.current?.setFormat(e.target.value.slice(1))}
          >
            <option value="" disabled>
              {format}
            </option>
            <option value="=">{calcText(lang, 'calcFormatGeneral')}</option>
            {FORMATS.map(([sample, pattern]) => (
              <option key={pattern} value={`=${pattern}`}>
                {sample}
              </option>
            ))}
          </select>
          <span className="wp-calc-message" role="status">
            {problem ||
              (state === 'loading' || state === 'failed'
                ? calcText(lang, state === 'loading' ? 'calcLoading' : 'calcFailed')
                : '')}
          </span>
          <button type="button" onClick={onCancel}>
            {props.cancelText}
          </button>
          <button
            type="button"
            className="wp-calc-done"
            disabled={state !== 'ready'}
            onClick={() => void done()}
          >
            {calcText(lang, 'calcDone')}
          </button>
        </div>
        {lost.length > 0 && (
          <div className="wp-calc-notice" role="alert">
            <span>{calcText(lang, 'calcFormulasLost', { cells: lost.join(', ') })}</span>
            {props.kept && (
              <button
                type="button"
                onClick={() => {
                  setLost([])
                  setSheet(props.kept ?? null)
                }}
              >
                {calcText(lang, 'calcOpenKept')}
              </button>
            )}
          </div>
        )}
        <div className="wp-calc-body" ref={host} />
      </div>
    </div>
  )
}
