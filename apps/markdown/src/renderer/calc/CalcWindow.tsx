// wordpad2 fork: the calculation table window (계산표). It takes a sheet and hands one back; where the
// sheet comes from and goes to is the caller's (in Markdown: MarkdownCalc.tsx).
import { useEffect, useRef, useState } from 'react'
import type { Lang } from '@genoffice/i18n'
import type { CalcEngine } from './calcEngine'
import { MAX_CALC_CELLS, type CalcSheet } from './calcSheet'
import './calc.css'

export interface CalcTexts {
  title: string
  done: string
  cancel: string
  loading: string
  failed: string
  tooLarge: string
  format: string
  general: string
  /** the button that goes back to the kept sheet, beside `notice` */
  openKept: string
}

/** the sample shown in the list is the name of the format */
const FORMATS: [sample: string, pattern: string][] = [
  ['1,234', '#,##0'],
  ['1,234.00', '#,##0.00'],
  ['12%', '0%'],
  ['12.3%', '0.0%'],
]

export function CalcWindow(props: {
  sheet: CalcSheet | null
  /** shown when the text's own edits replaced formulas; `kept` is the sheet from before them */
  notice?: string
  kept?: CalcSheet
  texts: CalcTexts
  lang: Lang
  dark: boolean
  onDone: (sheet: CalcSheet) => void
  onCancel: () => void
}) {
  const { texts, lang, dark, onCancel } = props
  const [sheet, setSheet] = useState(props.sheet)
  const [notice, setNotice] = useState(props.notice)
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
      if (result.rows.length * (result.rows[0]?.length ?? 0) > MAX_CALC_CELLS) {
        setProblem(texts.tooLarge)
        setState('ready')
      } else props.onDone(result)
    } catch (err) {
      console.error('[wordpad2] calculation table not read:', err)
      setProblem(texts.failed)
      setState('ready')
    }
  }

  return (
    <div className="wp-calc-backdrop">
      <div className="wp-calc" role="dialog" aria-modal="true" aria-label={texts.title}>
        <div className="wp-calc-head">
          <span className="wp-calc-title">{texts.title}</span>
          <select
            aria-label={texts.format}
            title={texts.format}
            value=""
            disabled={state !== 'ready'}
            onChange={(e) => engine.current?.setFormat(e.target.value.slice(1))}
          >
            <option value="" disabled>
              {texts.format}
            </option>
            <option value="=">{texts.general}</option>
            {FORMATS.map(([sample, pattern]) => (
              <option key={pattern} value={`=${pattern}`}>
                {sample}
              </option>
            ))}
          </select>
          <span className="wp-calc-message" role="status">
            {problem ||
              (state === 'loading' ? texts.loading : state === 'failed' ? texts.failed : '')}
          </span>
          <button type="button" onClick={onCancel}>
            {texts.cancel}
          </button>
          <button
            type="button"
            className="wp-calc-done"
            disabled={state !== 'ready'}
            onClick={() => void done()}
          >
            {texts.done}
          </button>
        </div>
        {notice && (
          <div className="wp-calc-notice" role="alert">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => {
                setNotice(undefined)
                setSheet(props.kept ?? null)
              }}
            >
              {texts.openKept}
            </button>
          </div>
        )}
        <div className="wp-calc-body" ref={host} />
      </div>
    </div>
  )
}
