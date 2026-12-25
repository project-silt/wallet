// A copy of the built extension that trusts a TEST key for the signed genesis hash. The wallet
// itself has no switch for this: the copy's files are edited, so a shipped build can't be turned
// into a test build and release-silt.mjs refuses one that has any other key.
//
//   node test-build.ts <out> <test-public.pem> [settings.json]
//
// settings.json (all optional): format and chain (in the signed file), name (system_chain), height
// (v1's last block, which is also the offset and sets the least minted total), host (where
// <host>.json and <host>.sig are) and rpc (the server in mainnet's place).
import { createPublicKey } from "node:crypto"
import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { RELEASE_KEY } from "../apps/extension/src/ui/silt/chain/releaseKey.ts"

// TEST_BUILD_FROM: an unpacked release package instead of the last local build
const DIST =
  process.env.TEST_BUILD_FROM ??
  new URL("../apps/extension/dist/chrome-mv3", import.meta.url).pathname
export const rawKey = (pem: string | Buffer) =>
  createPublicKey(pem).export({ type: "spki", format: "der" }).subarray(-1952).toString("base64")

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) =>
    statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]
  )

export function testBuild(
  out: string,
  pem: string | Buffer,
  o: {
    format?: string
    chain?: string
    name?: string
    height?: number
    host?: string
    rpc?: string
  } = {}
) {
  rmSync(out, { recursive: true, force: true })
  cpSync(DIST, out, { recursive: true })
  // [what the shipped code says, what the copy says]. Each must be in the build, and the two that
  // are short enough to turn up elsewhere must be there exactly once.
  const swaps: [string, string, once?: boolean][] = [[RELEASE_KEY, rawKey(pem)]]
  if (o.format) swaps.push(["silt-mainnet-genesis-v1", o.format])
  if (o.chain) swaps.push(["silt-mainnet-v2", o.chain])
  if (o.name) swaps.push(['!=="Silt"||', `!==${JSON.stringify(o.name)}||`, true])
  if (o.height) swaps.push(["=4e5,", `=${o.height},`, true])
  if (o.host) swaps.push(["https://siltnetwork.org/mainnet-genesis", o.host])
  if (o.rpc) swaps.push(["wss://rpc.siltnetwork.org", o.rpc])
  const js = files(out).filter((f) => f.endsWith(".js"))
  for (const [from, to, once] of swaps) {
    let found = 0
    for (const f of js) {
      const text = readFileSync(f, "utf8")
      // The checks live in the chunk that reads the predecessor record.
      if (!text.includes(from) || (once && !text.includes("silt:v2:predecessor"))) continue
      found += text.split(from).length - 1
      writeFileSync(f, text.replaceAll(from, to))
    }
    if (!found || (once && found !== 1))
      throw new Error(`Found ${found} times in the build: ${from.slice(0, 40)}`)
  }
  const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"))
  manifest.name = "Silt Wallet TEST KEY, not for real SILT"
  writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest))
  return out
}

if (import.meta.filename === process.argv[1]) {
  const [out, pem, settings] = process.argv.slice(2)
  testBuild(out, readFileSync(pem), settings ? JSON.parse(readFileSync(settings, "utf8")) : {})
  console.log(out)
}
