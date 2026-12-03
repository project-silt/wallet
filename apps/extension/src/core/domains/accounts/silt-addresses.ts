import type { Account } from "@talismn/keyring"

// A bare SS58 account ID does not encode its key type. A saved signing record can identify it.
export function classicalSiltDestinations(accounts: Account[]): Set<string> {
  const addresses = new Set<string>()
  for (const account of accounts) {
    if (account.type === "keypair" && account.curve === "silt-sr25519") {
      addresses.add(account.address)
      if (account.siltLinkedAddress) addresses.add(account.siltLinkedAddress)
    } else if (("curve" in account && ["sr25519", "ed25519", "ecdsa"].includes(account.curve)) ||
      account.type === "polkadot-vault") addresses.add(account.address)
  }
  return addresses
}
