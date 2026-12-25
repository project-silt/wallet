// SPDX-License-Identifier: GPL-3.0-or-later
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { Plugin } from "vite"

type License = { name: string; version: string; license: string; text: string }

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`

/**
 * The licences of every npm package whose code is in the build. WXT builds the background, the
 * pages and the content scripts one after another, so Vite's own `build.license` file only kept
 * the last one's. This adds all of them up; `write` runs when the whole build is done.
 */
export function siltLicenses() {
  const found = new Map<string, License>()

  const plugin = (): Plugin => ({
    name: "silt-licenses",
    generateBundle(_options, output) {
      const add = (path: string) => {
        const folder = /^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/?]+)(?:\/|\?|$)/.exec(path)?.[1]
        if (!folder || !existsSync(join(folder, "package.json"))) return
        const info = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"))
        const key = `${info.name}@${info.version}`
        if (!info.name || found.has(key)) return
        const texts = readdirSync(folder)
          .filter(
            (f) => /^(licen[sc]e|copying|notice)/i.test(f) && /^[^.]*(\.(md|txt|mit))?$/i.test(f)
          )
          .sort()
          .map((f) => readFileSync(join(folder, f), "utf8").trim())
        const license = info.license?.type ?? info.license ?? info.licenses?.[0]?.type
        // A few packages name MIT in package.json and ship no licence file.
        if (!texts.length && license === "MIT") {
          const author = (info.author?.name ?? info.author ?? "").replace(/\s*<.*$/, "")
          texts.push(
            `MIT License\n\nCopyright (c) ${author || `the ${info.name} authors`}\n\n${MIT}`
          )
        }
        if (!texts.length) this.error(`${key} ships no licence text`)
        found.set(key, {
          name: info.name,
          version: info.version,
          license: String(license ?? "see text"),
          text: texts.join("\n\n"),
        })
      }
      for (const chunk of Object.values(output))
        if (chunk.type === "chunk")
          for (const [id, module] of Object.entries(chunk.modules))
            if (module.renderedLength) add(id)
    },
  })

  const write = (directory: string) => {
    const order = (a: License, b: License) =>
      `${a.name}@${a.version}` < `${b.name}@${b.version}` ? -1 : 1
    writeFileSync(
      join(directory, "THIRD-PARTY-LICENSES.json"),
      `${JSON.stringify([...found.values()].sort(order), null, 2)}\n`
    )
  }
  return { plugin, write }
}
