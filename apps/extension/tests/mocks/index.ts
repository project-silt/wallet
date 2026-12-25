import { vi } from "vitest"

vi.mock("bcryptjs", async () => {
  const actual = await vi.importActual<typeof import("bcryptjs")>("bcryptjs")
  return {
    ...actual,
    genSalt: vi.fn((rounds: number) => `salt-${rounds}`),
    hash: vi.fn((password: string, salt: string) => `${password}.${salt}`),
    compare: vi.fn(
      (password: string, hash: string) => password === hash.slice(0, hash.lastIndexOf("."))
    ),
  }
})
