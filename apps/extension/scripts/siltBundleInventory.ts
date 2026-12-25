import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { Plugin } from "vite"

// Record package versions with emitted code for the local dependency audit.
// The WXT worker and pages compile in independent Vite builds.
export function siltBundleInventory(directory?: string): Plugin {
  const metadata = new Map<string, string | undefined>()
  return {
    name: "silt-bundle-inventory",
    generateBundle(_options, output) {
      const packages = new Set<string>()
      const modules: Record<string, Set<string>> = {}
      const entrypoints: string[] = []
      for (const chunk of Object.values(output)) {
        if (chunk.type !== "chunk") continue
        if (chunk.isEntry) entrypoints.push(chunk.fileName)
        for (const [id, module] of Object.entries(chunk.modules)) {
          if (!module.renderedLength) continue
          const path = id.replace(/^\0/, "")
          const sourcePath = path.split("?")[0]
          if (/\/node_modules\/(?:elliptic|crypto-browserify|@ethersproject\/signing-key)\//.test(sourcePath))
            this.error("The wallet contains the retired JavaScript signing backend: " + sourcePath)
          if (sourcePath.includes("/node_modules/bigint-buffer/") && !sourcePath.endsWith("/node_modules/bigint-buffer/dist/browser.js"))
            this.error("Only the pure browser implementation of bigint-buffer can ship: " + sourcePath)
          if (!directory) continue
          const match = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/?]+)(?:\/|\?|$)/.exec(path)
          if (!match) continue
          const folder = match[1]
          if (!metadata.has(folder)) {
            const manifest = join(folder, "package.json")
            const info = existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")) : {}
            metadata.set(
              folder,
              info.name && info.version ? `${info.name}@${info.version}` : undefined
            )
          }
          const value = metadata.get(folder)
          if (value) {
            packages.add(value)
            ;(modules[value] ??= new Set()).add(path.slice(folder.length + 1).split("?")[0])
          }
        }
      }
      if (!directory) return
      entrypoints.sort()
      const id = createHash("sha256").update(JSON.stringify(entrypoints)).digest("hex").slice(0, 16)
      mkdirSync(directory, { recursive: true })
      const packageModules = Object.fromEntries(
        [...packages].sort().map((name) => [name, [...modules[name]].sort()])
      )
      writeFileSync(
        join(directory, id + ".json"),
        JSON.stringify({ entrypoints, packages: Object.keys(packageModules), packageModules }) +
          "\n"
      )
    },
  }
}
