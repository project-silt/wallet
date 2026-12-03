// SPDX-License-Identifier: GPL-3.0-or-later
import { createECDH } from "node:crypto"
import { expect, it } from "vitest"
import { computePublicKey, recoverPublicKey } from "./siltEthereumPublicKey"

it("decodes the published EIP-155 signature in the formats used by the Ledger parser", () => {
  // Public worked example, https://eips.ethereum.org/EIPS/eip-155#example
  const digest = "0xdaf5a779ae972f972197303d7b574746c7ef83eadac0f2791ad23db92e4c8e53"
  const r = "0x28ef61340bd939bc2195fe537567866003e1a15d3c71ff63e1590620aa636276"
  const s = "0x67cbe9d8997f761aecb703304b3800ccf555c9f3dc64214b297fb1966a3b6d83"
  const reference = createECDH("secp256k1")
  reference.setPrivateKey(Buffer.alloc(32, 0x46))
  const publicKey = "0x" + reference.getPublicKey("hex", "uncompressed")
  const compressed = "0x" + reference.getPublicKey("hex", "compressed")

  expect(computePublicKey(compressed)).toBe(publicKey)
  expect(computePublicKey(publicKey, true)).toBe(compressed)
  for (const signature of [{r, s, recoveryParam: 0}, {r, s, v: 37}, r + s.slice(2) + "1b"])
    expect(recoverPublicKey(digest, signature)).toBe(publicKey)
  expect(() => recoverPublicKey("0x00", {r, s, v: 27})).toThrow()
})
