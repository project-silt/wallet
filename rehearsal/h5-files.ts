// The H5 rehearsal's signed files, read by the wallet's own code: the shipping wallet (release
// key, mainnet format) refuses each one, and a test copy's settings (H5's key and format) accept
// them. Files only; h5.ts runs the wallet itself.
//
//   node h5-files.ts <dir with h5-test-genesis-public.pem, seq1/, seq2/…>
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { readSignedGenesis } from "./lib/signedGenesis.ts"
import { rawKey } from "./test-build.ts"

const dir = process.argv[2]
const testKey = rawKey(readFileSync(join(dir, "h5-test-genesis-public.pem")))
// What a test copy does to the shipped code (test-build.ts), done to this copy of the source.
const source = readFileSync(new URL("./lib/signedGenesis.ts", import.meta.url), "utf8")
const { writeFileSync, rmSync } = await import("node:fs")
const copy = new URL("./lib/signedGenesisH5.ts", import.meta.url)
writeFileSync(
  copy,
  source
    .replaceAll("silt-mainnet-genesis-v1", "silt-rehearsal-genesis-v1")
    .replaceAll("silt-mainnet-v2", "silt-v2-rehearsal-h5")
)
const h5 = (await import(copy.href)) as typeof import("./lib/signedGenesis.ts")
rmSync(copy)
let failed = 0
const check = (what: string, ok: boolean, detail = "") => {
  if (!ok) failed++
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${detail && ` (${detail})`}`)
}
for (const seq of readdirSync(dir).filter((d) => /^seq\d+$/.test(d))) {
  const names = readdirSync(join(dir, seq))
  const bytes = (end: string) =>
    new Uint8Array(readFileSync(join(dir, seq, names.find((n) => n.endsWith(end)) as string)))
  const [json, sig] = [bytes(".json"), bytes(".sig")]
  check(`${seq}: the shipping wallet refuses it`, !readSignedGenesis(json, sig))
  check(
    `${seq}: even with H5's key in place, for its format`,
    !readSignedGenesis(json, sig, testKey)
  )
  const read = h5.readSignedGenesis(json, sig, testKey)
  check(`${seq}: the test copy accepts it`, !!read, `sequence ${read?.sequence}, ${read?.genesis}`)
}
process.exit(failed ? 1 : 0)
