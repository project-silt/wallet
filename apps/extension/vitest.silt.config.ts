// Unit tests for the Silt code (signing, extrinsic encoding). Pure functions, no browser
// stubs: the Talisman-wide setup in vitest.config.ts needs packages this fork removed.
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["src/core/silt/**/*.test.ts", "src/ui/silt/**/*.test.ts", "src/common/silt*.test.ts"],
    environment: "node",
  },
})
