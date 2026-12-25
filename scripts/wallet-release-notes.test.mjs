import assert from "node:assert/strict"
import test from "node:test"
import { releaseBody, shouldPromote, walletFiles } from "./wallet-release-notes.mjs"

function assets(zip) {
  return [zip, zip + ".sha256", zip + ".sha256.sig", "release-public.pem"]
    .map(name => ({ name, size: 100, state: "uploaded" }))
}
test("new uploads supply the command filenames while changelog and installation prose survive retries", () => {
  const old = walletFiles(assets("Silt-Wallet-3.7.8.zip"))
  const next = walletFiles(assets("Silt-Wallet-3.7.9.zip"))
  const body = releaseBody("New wallet features.", old) + "\n### Upgrade notes\nKeep your existing profile.\n"
  const updated = releaseBody(body, next)
  assert.equal(updated, body.replaceAll("3.7.8", "3.7.9"))
  assert.equal(releaseBody(updated, next), updated)
  assert.throws(() => walletFiles(assets("wallet.zip").slice(0, 2)), /Missing/)
  assert.throws(() => walletFiles(assets("wallet.zip").concat(assets("other.zip"))), /one uploaded/)
})
test("a draft, prerelease or retry of an older stable release cannot take Latest", () => {
  const stable = { id: 3, published_at: "2026-12-01", draft: false, prerelease: false }
  const older = { ...stable, id: 2 }
  const preview = { ...stable, id: 4, prerelease: true }
  const draft = { ...stable, id: 5, draft: true }
  const all = [older, stable, preview, draft]
  assert.equal(shouldPromote(stable, all), true)
  for (const other of [older, preview, draft]) assert.equal(shouldPromote(other, all), false)
})
