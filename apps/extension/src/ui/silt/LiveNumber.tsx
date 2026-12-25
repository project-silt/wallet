// SPDX-License-Identifier: GPL-3.0-or-later
import { type FC, useEffect, useRef, useState } from "react"
import { countAt, countable, easeOut } from "./countText"

/** How long a number takes to count to its new value. */
export const COUNT_MS = 400

const reduced = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * A formatted number that counts to its new value in 0.4 s when it changes (not on first show,
 * and not for people who asked for less motion), as siltapp's Live. Digits are tabular, and the
 * box never gets narrower than it has been, so the text beside it doesn't shuffle.
 */
export const Live: FC<{ children: string; className?: string }> = ({ children, className }) => {
  const [shown, setShown] = useState(children)
  const target = useRef(children)
  const raf = useRef(0)
  const width = useRef(0)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const from = target.current
    target.current = children
    cancelAnimationFrame(raf.current)
    if (from === children) return
    if (reduced() || !countable(from, children) || typeof requestAnimationFrame !== "function") {
      setShown(children)
      return
    }
    const t0 = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / COUNT_MS)
      setShown(countAt(from, children, easeOut(t)))
      if (t < 1) raf.current = requestAnimationFrame(step)
    }
    raf.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf.current)
  }, [children])
  useEffect(() => {
    const w = box.current?.offsetWidth ?? 0
    if (w > width.current && box.current) {
      width.current = w
      box.current.style.minWidth = `${w}px`
    }
  })
  return (
    <span ref={box} className={`inline-block tabular-nums ${className ?? ""}`.trim()}>
      {shown}
    </span>
  )
}
