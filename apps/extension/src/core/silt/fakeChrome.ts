// SPDX-License-Identifier: GPL-3.0-or-later
// For unit tests only.

/** Just enough of the browser for the password store and the keyring. */
export function fakeChrome() {
  const onChanged = new Set<(changes: object, area: string) => void>()
  const onAlarm = new Set<(alarm: { name: string }) => void>()
  const area = (name: string) => {
    const data: Record<string, unknown> = {}
    return {
      async get(keys?: string | string[] | null) {
        const want = keys == null ? Object.keys(data) : [keys].flat()
        return structuredClone(
          Object.fromEntries(want.filter((k) => k in data).map((k) => [k, data[k]]))
        )
      },
      async set(items: Record<string, unknown>) {
        Object.assign(data, structuredClone(items))
        const changes = Object.fromEntries(
          Object.entries(items).map(([k, newValue]) => [k, { newValue }])
        )
        for (const l of onChanged) l(changes, name)
      },
      async remove(keys: string | string[]) {
        for (const k of [keys].flat()) delete data[k]
      },
    }
  }
  return {
    onAlarm,
    storage: {
      local: area("local"),
      session: area("session"),
      onChanged: {
        addListener: (l: (c: object, a: string) => void) => onChanged.add(l),
        removeListener: (l: (c: object, a: string) => void) => onChanged.delete(l),
      },
    },
    alarms: {
      clear: async () => true,
      create: async () => {},
      get: async () => undefined,
      onAlarm: { addListener: (l: (a: { name: string }) => void) => onAlarm.add(l) },
    },
    extension: {},
    runtime: { id: "test", getURL: (p: string) => p, getManifest: () => ({}) },
  }
}
