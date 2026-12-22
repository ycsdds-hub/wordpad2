// wordpad2 fork: F11 writes in full screen with only the text and the status bar (wordpad's focus
// mode); F5 stays the reading show
import { useCallback, useEffect, useState } from 'react'
import { useManuscriptText } from './strings'

export function useFocusMode(presenting: boolean): { on: boolean; end: () => void; label: string } {
  const tx = useManuscriptText()
  const [on, setOn] = useState(false)
  const end = useCallback(() => {
    setOn(false)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }, [])
  useEffect(() => {
    if (presenting) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'F11' || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return
      e.preventDefault()
      if (on) return end()
      setOn(true)
      void document.documentElement.requestFullscreen().catch(() => {})
    }
    // Esc leaves full screen by itself
    const onChange = () => {
      if (!document.fullscreenElement) setOn(false)
    }
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('fullscreenchange', onChange)
    }
  }, [on, end, presenting])
  return { on: on && !presenting, end, label: tx('manuscriptFocusEnd') }
}
