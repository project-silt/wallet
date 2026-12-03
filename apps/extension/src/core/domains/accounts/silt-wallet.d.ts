import type { SiltSignatureRequest, SiltTransaction } from "./types"

type SiltIdentity = { account: string; address: string; bittensorAddress?: string }
export function exportWalletKey(vault: object, password: string): Promise<Uint8Array>
export function identityFromSeed(seed: Uint8Array, scheme: string): Promise<SiltIdentity>
export function withBittensorSecret<T>(
  phrase: string,
  path: string,
  phrasePassword: string,
  consume: (key: Uint8Array) => Promise<T>
): Promise<T>
export function signFromKeyring(
  secret: Uint8Array,
  scheme: string,
  address: string,
  kind: SiltSignatureRequest["kind"],
  request: SiltSignatureRequest["request"]
): Promise<SiltTransaction>
export function encryptSpendingKey(
  seed: Uint8Array,
  password: string,
  scheme: string
): Promise<{ vault: Record<string, unknown>; address: string }>
