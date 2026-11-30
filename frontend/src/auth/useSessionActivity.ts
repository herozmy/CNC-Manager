import { useEffect } from 'react'
import { api } from '../api'

/** Batch continuous input, including a final renewal after the last input. */
export function useSessionActivity(userId?: number) {
  useEffect(() => {
    if (userId == null) return
    let lastSent = 0
    let timer: number | undefined
    const send = () => {
      timer = undefined
      lastSent = Date.now()
      // The API client handles 401. The next interaction retries network failures.
      void api.activity().catch(() => {})
    }
    const onActivity = (event: Event) => {
      if (!event.isTrusted || document.visibilityState !== 'visible') return
      const delay = lastSent + 10_000 - Date.now()
      if (timer !== undefined) return
      if (delay <= 0) send()
      else timer = window.setTimeout(send, delay)
    }
    const events = ['pointerdown', 'pointermove', 'keydown', 'input', 'wheel', 'touchmove']
    for (const name of events) window.addEventListener(name, onActivity, { capture: true, passive: true })
    return () => {
      window.clearTimeout(timer)
      for (const name of events) window.removeEventListener(name, onActivity, true)
    }
  }, [userId])
}
