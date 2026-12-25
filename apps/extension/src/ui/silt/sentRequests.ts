// SPDX-License-Identifier: GPL-3.0-or-later
const KEY = "siltSentRequests"

const read = (): string[] => JSON.parse(sessionStorage.getItem(KEY) ?? "[]")

/**
 * Site requests this window has already sent. One whose result isn't known stays in the
 * background's queue; showing it again would offer the same payment a second time. Kept for as
 * long as the window, reloads included.
 */
export const markSent = (id: string) =>
  sessionStorage.setItem(KEY, JSON.stringify([...new Set([...read(), id])]))

export const wasSent = (id: string) => read().includes(id)
