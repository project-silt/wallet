import { X509Certificate } from "node:crypto"
import { readFileSync } from "node:fs"

/** Pins are release inputs. A public wallet has no direct-fetch or loopback fallback. */
export function siltNetworkProfile(env: Readonly<Record<string, string | undefined>>) {
  if (env.SILT_MAINNET_PQ_CONNECTOR !== undefined)
    throw new Error("Remove SILT_MAINNET_PQ_CONNECTOR. Public wallets include their TLS client.")
  const prefixes = ["SILT_MAINNET", "SILT_TESTNET"].filter(prefix =>
    ["RPC", "GENESIS", "RPC_CERT"].some(field => env[`${prefix}_${field}`] !== undefined))
  if (!prefixes.length) return null
  if (prefixes.length !== 1) throw new Error("Choose one public Silt network.")
  const prefix = prefixes[0]
  const endpoint = env[`${prefix}_RPC`], genesis = env[`${prefix}_GENESIS`], file = env[`${prefix}_RPC_CERT`]
  if (!endpoint || !genesis || !/^0x[0-9a-f]{64}$/i.test(genesis) || !file)
    throw new Error(`Set ${prefix}_RPC, ${prefix}_GENESIS and ${prefix}_RPC_CERT from the verified release.`)
  const url = new URL(endpoint)
  if (url.protocol !== "https:" || url.port || url.pathname !== "/" || url.username || url.password ||
      url.search || url.hash || !/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(url.hostname) || /^[\d.]+$/.test(url.hostname))
    throw new Error("Use a public HTTPS origin on port 443.")
  const pem = readFileSync(file, "utf8").trim()
  if (!/^-----BEGIN CERTIFICATE-----\s+[a-zA-Z0-9+/=\s]+-----END CERTIFICATE-----$/.test(pem))
    throw new Error("Supply exactly one public RPC endpoint certificate.")
  const cert = new X509Certificate(pem)
  if (cert.publicKey.asymmetricKeyType !== "ml-dsa-65" || cert.ca || !cert.verify(cert.publicKey) ||
      cert.subject !== cert.issuer || !cert.checkHost(url.hostname, {subject:"never", wildcards:false}))
    throw new Error("The release requires a self-signed ML-DSA-65 leaf matching the RPC DNS name.")
  return { name: prefix === "SILT_MAINNET" ? "Silt mainnet" : "Public testnet", endpoint: url.href,
    genesis: genesis.toLowerCase(), origin: url.origin, cert: cert.raw.toString("base64") }
}
