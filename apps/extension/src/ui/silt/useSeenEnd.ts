// SPDX-License-Identifier: GPL-3.0-or-later
import { type RefObject, useEffect, useState } from "react"

/**
 * Whether the end of the details was on screen since they were complete. Starts again when they
 * become incomplete, so nothing can be approved that came in below what was seen (audit SD-3).
 */
export function useSeenEnd(end: RefObject<HTMLElement | null>, isComplete: boolean): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    setSeen(false)
    if (!isComplete || !end.current) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setSeen(true)
    })
    observer.observe(end.current)
    return () => observer.disconnect()
  }, [end, isComplete])
  return seen && isComplete
}
