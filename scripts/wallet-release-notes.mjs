import { execFileSync } from "node:child_process"
import { createHash, createPublicKey, verify } from "node:crypto"
import { appendFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

const fingerprint = "f0dc3f1501c613848a95a58f9f47e10e823f700362b638d9bd172ce37bac690f"
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex")
const publicKeyFile = "release-public.pem"

export function walletFiles(assets) {
  const names = assets.filter(asset => asset.state === "uploaded" && asset.size > 0).map(asset => asset.name)
  const zips = names.filter(name => /^[A-Za-z0-9][A-Za-z0-9._-]*\.zip$/.test(name))
  if (zips.length !== 1) throw Error("Expected one uploaded wallet ZIP")
  const [zip] = zips
  const checksum = zip + ".sha256"
  const signature = checksum + ".sig"
  for (const name of [checksum, signature, publicKeyFile]) {
    if (!names.includes(name)) throw Error("Missing uploaded release asset: " + name)
  }
  return { zip, checksum, signature }
}

export function verifyFiles({ zip }, archive, checksum, signature, pem) {
  const key = createPublicKey(pem)
  if (key.asymmetricKeyType !== "ml-dsa-65" || sha256(key.export({ type: "spki", format: "der" })) !== fingerprint)
    throw Error("Wallet release key differs from the founding key")
  if (!verify(null, checksum, key, signature)) throw Error("Invalid wallet checksum signature")
  if (checksum.toString("utf8").trimEnd() !== sha256(archive) + "  " + zip)
    throw Error("Signed checksum does not identify the uploaded wallet ZIP")
}

export function releaseBody(body, { checksum, signature }) {
  const commands = [
    "```sh",
    "openssl pkey -pubin -in release-public.pem -outform DER | openssl dgst -sha256",
    "openssl pkeyutl -verify -pubin -inkey release-public.pem -rawin \\",
    `  -in ${checksum} -sigfile ${signature}`,
    `shasum -a 256 -c ${checksum}`,
    "```",
  ].join("\n")
  const heading = "### Verify and install"
  // Existing release notes can carry a previous version's commands. Keep all authored prose.
  const match = /^### Verify and install[ \t]*\r?$/m.exec(body)
  if (match) {
    const after = body.slice(match.index + match[0].length)
    const end = after.search(/^#{1,3} /m)
    const section = end < 0 ? after : after.slice(0, end)
    const blocks = [...section.matchAll(/^```(?:sh|bash)\r?\n[\s\S]*?^```[ \t]*\r?$/gm)]
      .filter(([block]) => block.includes("openssl pkeyutl -verify") && block.includes("shasum -a 256"))
    if (blocks.length !== 1) throw Error("Could not identify the verification commands in the existing Verify and install section")
    const start = match.index + match[0].length + blocks[0].index
    return body.slice(0, start) + commands + body.slice(start + blocks[0][0].length)
  }
  const instructions = [
    heading,
    "Download the wallet ZIP, checksum, signature and public key into one directory. Use OpenSSL 3.5 or later. Compare the public-key fingerprint with the founding fingerprint obtained through an independent channel before verifying the ZIP.",
    "Founding key fingerprint: `" + fingerprint + "`.",
    commands,
    "After both checks pass, extract the ZIP. For an existing unpacked installation, update its files and click **Reload** on the same card at `chrome://extensions`. For a fresh install, select **Load unpacked** and choose the folder containing `manifest.json`. [Wallet guide](https://siltnetwork.org/docs/browser-wallet.html)",
  ].join("\n\n")
  return [body.trimEnd(), instructions].filter(Boolean).join("\n\n") + "\n"
}

export function shouldPromote(release, releases) {
  if (release.draft || release.prerelease || !release.published_at) return false
  return !releases.some(other => !other.draft && !other.prerelease && other.published_at &&
    (other.published_at > release.published_at || (other.published_at === release.published_at && other.id > release.id)))
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY
  const tag = process.env.WALLET_TAG
  if (repo !== "project-silt/wallet" || !tag) throw Error("Expected a project-silt/wallet release tag")
  const api = (...args) => JSON.parse(execFileSync("gh", ["api", ...args], { encoding: "utf8" }))
  const base = "repos/" + repo + "/releases"
  const release = api(base + "/tags/" + encodeURIComponent(tag))
  if (release.draft || !release.published_at || release.tag_name !== tag) throw Error("Expected a published release")
  const files = walletFiles(release.assets)
  const bytes = await Promise.all([files.zip, files.checksum, files.signature, publicKeyFile].map(async name => {
    const url = "https://github.com/" + repo + "/releases/download/" + encodeURIComponent(tag) + "/" + name
    const response = await fetch(url)
    if (!response.ok) throw Error("Could not download " + name + " (" + response.status + ")")
    return Buffer.from(await response.arrayBuffer())
  }))
  verifyFiles(files, ...bytes)
  // Re-read the changelog after downloads so recent human edits are retained.
  const current = api(base + "/" + release.id)
  if (current.draft || current.tag_name !== tag) throw Error("Release changed during verification")
  if (JSON.stringify(current.assets.map(a => a.id).sort()) !== JSON.stringify(release.assets.map(a => a.id).sort()) ||
      JSON.stringify(walletFiles(current.assets)) !== JSON.stringify(files)) throw Error("Release assets changed during verification")
  const body = releaseBody(current.body || "", files)
  const promote = shouldPromote(current, api("--paginate", "--slurp", base + "?per_page=100").flat())
  const summary = `Verified ${files.zip}. Latest eligible: ${promote}.`
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n\n" + body)
  if (process.env.GITHUB_EVENT_NAME === "release") {
    const payload = JSON.stringify({ body, make_latest: promote ? "true" : "false" })
    appendFileSync(process.env.GITHUB_OUTPUT,
      `id=${current.id}\nupdated=${current.updated_at}\npayload=${payload}\n`)
  }
  console.log(summary)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
