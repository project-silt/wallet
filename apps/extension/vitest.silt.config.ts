// Unit tests for the Silt code (signing, extrinsic encoding). Pure functions, no browser
// stubs: the Talisman-wide setup in vitest.config.ts needs packages this fork removed.
import path from "node:path"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    // the workspace packages' sources, so nothing has to be built first
    conditions: ["@talismn/source", "import", "module", "default"],
    alias: {
      "@common": path.resolve(__dirname, "src/common"),
      "@core": path.resolve(__dirname, "src/core"),
      "@ui": path.resolve(__dirname, "src/ui"),
    },
  },
  ssr: { resolve: { conditions: ["@talismn/source", "import", "module", "default"] } },
  test: {
    include: [
      "src/core/silt/**/*.test.ts",
      "src/core/domains/dapp/*.test.ts",
      "src/ui/silt/**/*.test.{ts,tsx}",
      "src/ui/domains/Staking/shared/*.test.ts",
      "src/ui/domains/Swap/*.test.ts",
      "src/common/silt*.test.ts",
      "src/ui/styles/*.test.ts",
      "src/ui/util/formatBalance.test.ts",
    ],
    environment: "node",
  },
})
