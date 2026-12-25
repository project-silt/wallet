// SPDX-License-Identifier: GPL-3.0-or-later
// The numbers inside a formatted string ("1,234.50 SILT"), counted from the old figure to the new
// one (siltapp countText.ts, e125685).
const NUM = /\d[\d,]*(?:\.\d+)?/g
const parts = (s: string) => ({ shape: s.replace(NUM, "#"), nums: s.match(NUM) ?? [] })
const read = (t: string) => ({
  v: Number(t.replace(/,/g, "")),
  dp: t.includes(".") ? t.length - t.indexOf(".") - 1 : 0,
  group: t.includes(","),
})
const show = (v: number, dp: number, group: boolean) =>
  v.toLocaleString("en-US", {
    minimumFractionDigits: dp,
    maximumFractionDigits: dp,
    useGrouping: group,
  })

/** Can `from` count to `to`? Only when the words around the numbers are the same. */
export function countable(from: string, to: string) {
  const a = parts(from)
  const b = parts(to)
  return a.shape === b.shape && a.nums.length > 0 && a.nums.some((n, i) => n !== b.nums[i])
}

/** The text at `t` (0 to 1) of the way from `from` to `to`. Unchanged figures stay as they are. */
export function countAt(from: string, to: string, t: number) {
  const a = parts(from).nums
  const b = parts(to).nums
  let i = 0
  return to.replace(NUM, (target) => {
    const f = a[i]
    const tg = b[i++] ?? target
    if (f === undefined || f === tg) return target
    const x = read(f)
    const y = read(tg)
    const dp = Math.max(x.dp, y.dp)
    const group = x.group || y.group
    return t >= 1 ? target : show(x.v + (y.v - x.v) * t, dp, group)
  })
}

/** siltapp's easing: ease-out cubic. */
export const easeOut = (t: number) => 1 - (1 - t) ** 3
