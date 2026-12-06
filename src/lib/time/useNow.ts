import { useEffect, useState } from 'react'
import { getNowMs, timeBus } from './timeService'

/**
 * Current time, re-read from Date.now() on every timeBus tick (1s) and on
 * visibilitychange / focus / online. `throttleMs` lets callers that only
 * need minute-level accuracy (e.g. the now-line) skip re-renders.
 */
export function useNowMs(throttleMs: number = 1000): number {
  const [nowMs, setNowMs] = useState<number>(() => getNowMs())

  useEffect(() => {
    let last = Date.now()
    return timeBus.subscribe((now) => {
      if (now - last >= throttleMs || now < last) {
        last = now
        setNowMs(now)
      }
    })
  }, [throttleMs])

  return nowMs
}
