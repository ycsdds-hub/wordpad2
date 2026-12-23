// wordpad2 fork: "Put in document" of the window a document editor opens (electron-utils/sheet-picture)
import { useEffect, useRef, useState } from 'react'
import type { SheetLayout, SheetWindowBridge } from '@genoffice/electron-utils/sheet-picture'
import { calcText } from '@genoffice/ui/calc-strings'
import { getLang } from './i18n/locale'

export const IN_SHEET_PICTURE =
  new URLSearchParams(window.location.search).get('sheetPicture') === '1'

interface Props {
  disabled: boolean
  /** commits the open cell and lays the active sheet out; null when it could not (and said why) */
  layout: () => Promise<SheetLayout | null>
  setMessage: (text: string) => void
}

export function SheetPictureButton({ disabled, layout, setMessage }: Props) {
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const bridge = (window as unknown as { wordpad2SheetWindow?: SheetWindowBridge })
    .wordpad2SheetWindow

  const put = async () => {
    if (running.current || disabled || !bridge) return
    running.current = true
    setBusy(true)
    try {
      const laidOut = await layout()
      if (!laidOut) return
      // on success the window closes
      const result = await bridge.put(laidOut)
      if (result !== 'ok')
        setMessage(calcText(getLang(), result === 'too-large' ? 'sheetTooLarge' : 'sheetFailed'))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : calcText(getLang(), 'sheetFailed'))
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  const latest = useRef(put)
  latest.current = put
  useEffect(() => bridge?.onAsk(() => void latest.current()), [bridge])

  return (
    <button
      type="button"
      className="qa-btn sheet-picture-put"
      data-tip={calcText(getLang(), 'sheetTip')}
      disabled={disabled || busy}
      onClick={() => void put()}
    >
      {calcText(getLang(), 'calcDone')}
    </button>
  )
}
