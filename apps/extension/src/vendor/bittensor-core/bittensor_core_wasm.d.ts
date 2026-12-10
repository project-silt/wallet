/* tslint:disable */
/* eslint-disable */
/**
 * The block at which a mortal era starts (its `birth`).
 */
export function eraBirth(period: any, current: any): number
/**
 * Derive the deterministic M-of-N multisig account for a signer set.
 *
 * Takes raw 32-byte public keys; returns `[accountId, sortedPublicKeys]`.
 */
export function multisigAccountId(signatories: Array<any>, threshold: number): Array<any>
/**
 * Verify a signature against an SS58 address without holding the secret key.
 */
export function verifySignature(
  message: any,
  signature: Uint8Array,
  ss58_address: string,
  crypto_type?: CryptoType | null
): boolean
/**
 * Decode an SS58 address to its raw 32-byte public key.
 */
export function ss58Decode(ss58_address: string): Uint8Array
/**
 * Encode a raw 32-byte public key as an SS58 address.
 */
export function ss58Encode(public_key: Uint8Array, ss58_format?: number | null): string
/**
 * Verify an ML-DSA/Falcon authorization envelope against independently
 * resolved authority (descriptor, generation and 64-byte commitment).
 */
export function verifyMldsaAuthorization(
  proof: Uint8Array,
  payload: Uint8Array,
  descriptor: Uint8Array,
  generation: bigint,
  expected_commitment: Uint8Array
): boolean
/**
 * Decode a hashed/ML-DSA receiving address back to its public descriptor.
 */
export function decodeHashedReceivingAddress(address: string): Uint8Array
/**
 * The RFC-0078 metadata digest: the 32-byte hash signed via the
 * `CheckMetadataHash` extension.
 */
export function metadataDigest(
  metadata_bytes: Uint8Array,
  spec_version: number,
  spec_name: string,
  base58_prefix?: number | null,
  decimals?: number | null,
  token_symbol?: string | null
): Uint8Array
/**
 * The SCALE-encoded metadata proof an offline signer decodes on-device
 * (appended after the signature payload when signing).
 */
export function generateExtrinsicProof(
  call_data: Uint8Array,
  included_in_extrinsic: Uint8Array,
  included_in_signed_data: Uint8Array,
  metadata_bytes: Uint8Array,
  spec_version: number,
  spec_name: string,
  base58_prefix?: number | null,
  decimals?: number | null,
  token_symbol?: string | null
): Uint8Array
/**
 * This binding crate's version (mirrors the Python binding's
 * `__core_version__`, which likewise reports the binding, not the core).
 */
export function coreVersion(): string
/**
 * Timelock-encrypted weights commitment using the stateful epoch model
 * (v2): simulates the chain's block pipeline to find the reveal block, then
 * encrypts to the drand round covering it. Returns `[ciphertext, round]`.
 */
export function getEncryptedCommitV2(
  uids: Uint16Array,
  weights: Uint16Array,
  version_key: any,
  last_epoch_block: any,
  pending_epoch_at: any,
  subnet_epoch_index: any,
  tempo: number,
  blocks_since_last_step: any,
  current_block: any,
  subnet_reveal_period_epochs: any,
  block_time: number,
  hotkey: Uint8Array
): Array<any>
/**
 * Encrypt a string commitment to the round `blocksUntilReveal` blocks from
 * now. Returns `[ciphertext, round]`.
 */
export function getEncryptedCommitment(
  data: string,
  blocks_until_reveal: any,
  block_time?: number | null
): Array<any>
/**
 * Encrypt binary data to the round `nBlocks` blocks from now, wrapped in
 * the `UserData` envelope carrying the reveal round. Returns
 * `[ciphertext, round]`.
 */
export function encrypt(data: Uint8Array, n_blocks: any, block_time?: number | null): Array<any>
/**
 * Encrypt binary data to a specific drand reveal round, wrapped in the
 * `UserData` envelope. Returns `[ciphertext, round]`.
 */
export function encryptAtRound(data: Uint8Array, reveal_round: any): Array<any>
/**
 * The drand reveal round a `UserData` envelope was encrypted to. The shell
 * fetches this round's BLS signature and calls `decryptWithSignature`.
 */
export function revealRound(encrypted_data: Uint8Array): number
/**
 * Inner compressed TLE ciphertext from a `UserData` envelope, for
 * `Commitments.set_commitment` `TimelockEncrypted.encrypted`.
 */
export function innerCiphertext(encrypted_data: Uint8Array): Uint8Array
/**
 * Decrypt a `UserData` envelope with an already-fetched signature (hex).
 */
export function decryptWithSignature(encrypted_data: Uint8Array, signature_hex: string): Uint8Array
/**
 * Encrypt data using ML-KEM-768 + XChaCha20Poly1305. The public key is
 * rotated every block and can be queried from the NextKey storage item.
 */
export function encryptMlkem768(
  pk_bytes: Uint8Array,
  plaintext: Uint8Array,
  include_key_hash?: boolean | null
): Uint8Array
/**
 * The KDF identifier used by ML-KEM encryption.
 */
export function mlkemKdfId(): Uint8Array
/**
 * Crypto type codes, matching the py-substrate-interface / btwallet
 * convention (`CRYPTO_ED25519 = 0`, `CRYPTO_SR25519 = 1`).
 */
export enum CryptoType {
  Ed25519 = 0,
  Sr25519 = 1,
  Hashed = 4,
  HashedEd25519 = 6,
  /**
   * Rotating (registered) ML-DSA-65 account: HashedAccounts profile 4.
   */
  MlDsa65 = 7,
  /**
   * Registration-free fixed ML-DSA-65 account: profile 5.
   */
  MlDsa65Fixed = 8,
}
/**
 * An sr25519 or ed25519 keypair backed by the workspace's sp-core.
 */
export class Keypair {
  free(): void
  [Symbol.dispose](): void
  /**
   * Public-only keypair from an SS58 address and/or raw public key bytes.
   */
  constructor(
    ss58_address?: string | null,
    public_key?: Uint8Array | null,
    crypto_type?: CryptoType | null,
    ss58_format?: number | null
  )
  /**
   * Derive a keypair from a BIP39 mnemonic (with optional password).
   */
  static fromMnemonic(
    mnemonic: string,
    crypto_type?: CryptoType | null,
    password?: string | null,
    account_type?: string | null
  ): Keypair
  /**
   * Derive a keypair from a 32-byte seed.
   */
  static fromSeed(
    seed: Uint8Array,
    crypto_type?: CryptoType | null,
    account_type?: string | null
  ): Keypair
  /**
   * Derive a keypair from a secret URI (e.g. `//Alice` or
   * `<mnemonic>//hard/soft`).
   */
  static fromUri(uri: string, crypto_type?: CryptoType | null): Keypair
  /**
   * Derive a keypair from a hex-encoded private key or seed bytes.
   */
  static fromPrivateKey(
    private_key: string,
    crypto_type?: CryptoType | null,
    account_type?: string | null
  ): Keypair
  /**
   * Restore a watch-only rotating account, including its stable identity.
   */
  static fromHashedDescriptor(descriptor: Uint8Array, ss58_format?: number | null): Keypair
  /**
   * Select the generation read from chain without mutating the wallet.
   */
  atGeneration(generation: bigint): Keypair
  hashedCommitment(generation: bigint): Uint8Array
  /**
   * Sign a complete, unshortened ML-DSA payload; returns the canonical
   * MlDsaSignerAddress envelope.
   */
  signMldsa(payload: Uint8Array): Uint8Array
  hashedReceivingAddress(): string
  /**
   * Sign a fully composed standard v4 payload for a rotating account.
   */
  signHashed(implication: Uint8Array): Uint8Array
  /**
   * Generate a fresh mnemonic with `nWords` (12/15/18/21/24; default 12).
   */
  static generateMnemonic(n_words?: number | null): string
  /**
   * Sign a message (Uint8Array, `0x`-hex string, or UTF-8 string);
   * returns the raw 64-byte signature.
   */
  sign(message: any): Uint8Array
  /**
   * Verify a signature. Matches btwallet's `<Bytes>` wrapping fallback.
   */
  verify(message: any, signature: Uint8Array): boolean
  readonly accountType: string
  readonly signingScheme: string
  readonly hashedDescriptor: Uint8Array
  /**
   * Signing generation this view is pinned to (see `atGeneration`).
   */
  readonly hashedGeneration: bigint
  /**
   * Current-generation signing public key (1952 bytes for ML-DSA-65).
   */
  readonly hashedSigningPublicKey: Uint8Array
  readonly hashedNextCommitment: Uint8Array
  readonly hashedCurrentCommitment: Uint8Array
  readonly cryptoType: number
  readonly publicKey: Uint8Array
  readonly ss58Address: string
  readonly ss58Format: number
}
/**
 * One runtime's complete metadata view and SCALE codec, parsed once from
 * the raw `MetadataVersioned` bytes the transport downloads and caches.
 */
export class Runtime {
  free(): void
  [Symbol.dispose](): void
  /**
   * Parse a raw `MetadataVersioned` blob (magic `meta` + version byte +
   * V14/V15 payload).
   */
  constructor(
    metadata_bytes: Uint8Array,
    spec_version: number,
    transaction_version: number,
    ss58_format?: number | null
  )
  /**
   * Decode SCALE `data` as `typeString`, returning plain JS values.
   */
  decode(type_string: string, data: Uint8Array, strict?: boolean | null): any
  /**
   * Bulk decode. Type specs resolve once per distinct string; one FFI
   * crossing per page instead of one per entry.
   */
  batchDecode(type_strings: string[], datas: Array<any>): Array<any>
  /**
   * SCALE-encode `value` as `typeString`.
   */
  encode(type_string: string, value: any): Uint8Array
  /**
   * Portable-registry type id for a named type, or undefined.
   */
  typeIdOf(name: string): number | undefined
  typeNameOf(id: number): string | undefined
  /**
   * The portable registry as a JSON string (for registry-walking tooling).
   */
  registryJson(): string
  /**
   * Compose a call to raw SCALE bytes. Params may embed pre-composed
   * calls as `Uint8Array` (Sudo, batches, proxies).
   */
  composeCall(module: string, _function: string, params: any): Uint8Array
  /**
   * Decode raw call bytes into the plain call object
   * (`call_module`/`call_function`/`call_args`/`call_hash`).
   */
  decodeCall(data: Uint8Array): any
  /**
   * Storage-item metadata, or throws NotInRuntimeError.
   */
  storageEntry(pallet: string, storage_function: string): any
  /**
   * The 32-byte item prefix (`twox128(prefix) ++ twox128(name)`).
   */
  storagePrefix(pallet: string, storage_function: string): Uint8Array
  /**
   * The full storage key for one item (params may be a partial prefix).
   */
  storageKey(pallet: string, storage_function: string, params: Array<any>): Uint8Array
  /**
   * Keys for many parameter sets of one item; takes an array of
   * parameter arrays, returns an array of `Uint8Array`s.
   */
  storageKeyBatch(pallet: string, storage_function: string, params_list: Array<any>): Array<any>
  /**
   * Recover the free map-key components from one full storage key
   * (`fixed` leading params were part of the queried prefix).
   */
  decodeStorageKeyParams(
    pallet: string,
    storage_function: string,
    key: Uint8Array,
    fixed?: number | null
  ): Array<any>
  /**
   * Decode one page of a storage map in a single crossing: recover the
   * free key components from each full storage key and decode each value.
   * Returns `[key, value]` pairs; a single free key yields a scalar key,
   * multiple yield an array.
   */
  decodeMapPairs(
    pallet: string,
    storage_function: string,
    raw_keys: Array<any>,
    raw_values: Array<any>,
    fixed?: number | null
  ): Array<any>
  /**
   * Like `decodeMapPairs`, but takes the raw `state_queryStorageAt`
   * change tuples as `[keyHex, valueHex | null]` pairs (`null` values —
   * keys deleted between the key listing and the value fetch — are
   * skipped).
   */
  decodeMapChanges(
    pallet: string,
    storage_function: string,
    changes: Array<any>,
    fixed?: number | null
  ): Array<any>
  /**
   * Decoded value of a pallet constant, or undefined when it does not
   * exist.
   */
  constant(module: string, name: string): any
  /**
   * `[name, docs]` for a dispatch module error.
   */
  moduleError(module_index: number, error_index: number): Array<any>
  /**
   * Ordered identifiers of the runtime's signed extensions.
   */
  signedExtensionIdentifiers(): string[]
  /**
   * Era bytes for `"00"` or `{period: N, phase/current: M}`.
   */
  encodeEra(era: any): Uint8Array
  /**
   * The signature payload split at its wire seams:
   * `[includedInExtrinsic, includedInSignedData]`.
   */
  signaturePayloadParts(
    era: any,
    nonce: any,
    tip: any,
    tip_asset_id: any,
    genesis_hash: Uint8Array,
    era_block_hash: Uint8Array,
    metadata_hash?: Uint8Array | null
  ): Array<any>
  /**
   * The exact bytes a signer signs for the given raw call (blake2b-hashed
   * when longer than 256 bytes, per the Substrate convention).
   */
  signaturePayload(
    call_data: Uint8Array,
    era: any,
    nonce: any,
    tip: any,
    tip_asset_id: any,
    genesis_hash: Uint8Array,
    era_block_hash: Uint8Array,
    metadata_hash?: Uint8Array | null
  ): Uint8Array
  /**
   * Assemble the full signed extrinsic; returns `[bytes, hash]`.
   */
  encodeSignedExtrinsic(
    call_data: Uint8Array,
    public_key: Uint8Array,
    signature: Uint8Array,
    signature_version: number,
    era: any,
    nonce: any,
    tip: any,
    tip_asset_id: any,
    metadata_hash_enabled?: boolean | null
  ): Array<any>
  /**
   * Decode one raw extrinsic into its plain value object.
   */
  decodeExtrinsic(data: Uint8Array, strict?: boolean | null): any
  /**
   * `{api: {method: {name, inputs: [[name, typeString]], output,
   * docs}}}` from V15 metadata (empty for V14).
   */
  runtimeApiMap(): any
  /**
   * The codegen IR: `{specVersion, pallets: [...], runtimeApis: [...]}`
   * with call args/docs, indexed errors, storage entries (name + value
   * type identity), and constant names.
   */
  metadataIr(): any
  readonly specVersion: number
  readonly transactionVersion: number
  readonly ss58Format: number
  readonly isV15: boolean
  readonly extrinsicVersion: number
}

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module

export interface InitOutput {
  readonly memory: WebAssembly.Memory
  readonly __wbg_runtime_free: (a: number, b: number) => void
  readonly runtime_new: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number
  ) => [number, number, number]
  readonly runtime_specVersion: (a: number) => number
  readonly runtime_transactionVersion: (a: number) => number
  readonly runtime_ss58Format: (a: number) => number
  readonly runtime_isV15: (a: number) => number
  readonly runtime_extrinsicVersion: (a: number) => number
  readonly runtime_decode: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number
  ) => [number, number, number]
  readonly runtime_batchDecode: (
    a: number,
    b: number,
    c: number,
    d: any
  ) => [number, number, number]
  readonly runtime_encode: (
    a: number,
    b: number,
    c: number,
    d: any
  ) => [number, number, number, number]
  readonly runtime_typeIdOf: (a: number, b: number, c: number) => number
  readonly runtime_typeNameOf: (a: number, b: number) => [number, number]
  readonly runtime_registryJson: (a: number) => [number, number, number, number]
  readonly runtime_composeCall: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: any
  ) => [number, number, number, number]
  readonly runtime_decodeCall: (a: number, b: number, c: number) => [number, number, number]
  readonly runtime_storageEntry: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number
  ) => [number, number, number]
  readonly runtime_storagePrefix: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number
  ) => [number, number, number, number]
  readonly runtime_storageKey: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: any
  ) => [number, number, number, number]
  readonly runtime_storageKeyBatch: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: any
  ) => [number, number, number]
  readonly runtime_decodeStorageKeyParams: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
    g: number,
    h: number
  ) => [number, number, number]
  readonly runtime_decodeMapPairs: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: any,
    g: any,
    h: number
  ) => [number, number, number]
  readonly runtime_decodeMapChanges: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: any,
    g: number
  ) => [number, number, number]
  readonly runtime_constant: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number
  ) => [number, number, number]
  readonly runtime_moduleError: (a: number, b: number, c: number) => [number, number, number]
  readonly runtime_signedExtensionIdentifiers: (a: number) => [number, number]
  readonly runtime_encodeEra: (a: number, b: any) => [number, number, number, number]
  readonly runtime_signaturePayloadParts: (
    a: number,
    b: any,
    c: any,
    d: any,
    e: any,
    f: number,
    g: number,
    h: number,
    i: number,
    j: number,
    k: number
  ) => [number, number, number]
  readonly runtime_signaturePayload: (
    a: number,
    b: number,
    c: number,
    d: any,
    e: any,
    f: any,
    g: any,
    h: number,
    i: number,
    j: number,
    k: number,
    l: number,
    m: number
  ) => [number, number, number, number]
  readonly runtime_encodeSignedExtrinsic: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
    g: number,
    h: number,
    i: any,
    j: any,
    k: any,
    l: any,
    m: number
  ) => [number, number, number]
  readonly runtime_decodeExtrinsic: (
    a: number,
    b: number,
    c: number,
    d: number
  ) => [number, number, number]
  readonly runtime_runtimeApiMap: (a: number) => [number, number, number]
  readonly runtime_metadataIr: (a: number) => [number, number, number]
  readonly eraBirth: (a: any, b: any) => [number, number, number]
  readonly multisigAccountId: (a: any, b: number) => [number, number, number]
  readonly __wbg_keypair_free: (a: number, b: number) => void
  readonly keypair_new: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number
  ) => [number, number, number]
  readonly keypair_fromMnemonic: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
    g: number
  ) => [number, number, number]
  readonly keypair_accountType: (a: number) => [number, number]
  readonly keypair_signingScheme: (a: number) => [number, number]
  readonly keypair_fromSeed: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number
  ) => [number, number, number]
  readonly keypair_fromUri: (a: number, b: number, c: number) => [number, number, number]
  readonly keypair_fromPrivateKey: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number
  ) => [number, number, number]
  readonly keypair_fromHashedDescriptor: (
    a: number,
    b: number,
    c: number
  ) => [number, number, number]
  readonly keypair_atGeneration: (a: number, b: bigint) => [number, number, number]
  readonly keypair_hashedDescriptor: (a: number) => [number, number, number, number]
  readonly keypair_hashedGeneration: (a: number) => [bigint, number, number]
  readonly keypair_hashedSigningPublicKey: (a: number) => [number, number, number, number]
  readonly keypair_hashedNextCommitment: (a: number) => [number, number, number, number]
  readonly keypair_hashedCommitment: (a: number, b: bigint) => [number, number, number, number]
  readonly keypair_signMldsa: (a: number, b: number, c: number) => [number, number, number, number]
  readonly keypair_hashedCurrentCommitment: (a: number) => [number, number, number, number]
  readonly keypair_hashedReceivingAddress: (a: number) => [number, number, number, number]
  readonly keypair_signHashed: (a: number, b: number, c: number) => [number, number, number, number]
  readonly keypair_generateMnemonic: (a: number) => [number, number, number, number]
  readonly keypair_cryptoType: (a: number) => number
  readonly keypair_publicKey: (a: number) => [number, number]
  readonly keypair_ss58Address: (a: number) => [number, number]
  readonly keypair_ss58Format: (a: number) => number
  readonly keypair_sign: (a: number, b: any) => [number, number, number, number]
  readonly keypair_verify: (a: number, b: any, c: number, d: number) => [number, number, number]
  readonly verifySignature: (
    a: any,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number
  ) => [number, number, number]
  readonly ss58Decode: (a: number, b: number) => [number, number, number, number]
  readonly ss58Encode: (a: number, b: number, c: number) => [number, number, number, number]
  readonly verifyMldsaAuthorization: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
    g: bigint,
    h: number,
    i: number
  ) => [number, number, number]
  readonly decodeHashedReceivingAddress: (a: number, b: number) => [number, number, number, number]
  readonly metadataDigest: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
    g: number,
    h: number,
    i: number
  ) => [number, number, number, number]
  readonly generateExtrinsicProof: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number,
    f: number,
    g: number,
    h: number,
    i: number,
    j: number,
    k: number,
    l: number,
    m: number,
    n: number,
    o: number
  ) => [number, number, number, number]
  readonly coreVersion: () => [number, number]
  readonly getEncryptedCommitV2: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: any,
    f: any,
    g: any,
    h: any,
    i: number,
    j: any,
    k: any,
    l: any,
    m: number,
    n: number,
    o: number
  ) => [number, number, number]
  readonly getEncryptedCommitment: (
    a: number,
    b: number,
    c: any,
    d: number,
    e: number
  ) => [number, number, number]
  readonly encrypt: (a: number, b: number, c: any, d: number, e: number) => [number, number, number]
  readonly encryptAtRound: (a: number, b: number, c: any) => [number, number, number]
  readonly revealRound: (a: number, b: number) => [number, number, number]
  readonly innerCiphertext: (a: number, b: number) => [number, number, number, number]
  readonly decryptWithSignature: (
    a: number,
    b: number,
    c: number,
    d: number
  ) => [number, number, number, number]
  readonly encryptMlkem768: (
    a: number,
    b: number,
    c: number,
    d: number,
    e: number
  ) => [number, number, number, number]
  readonly mlkemKdfId: () => [number, number]
  readonly __wbindgen_exn_store: (a: number) => void
  readonly __externref_table_alloc: () => number
  readonly __wbindgen_export_2: WebAssembly.Table
  readonly __wbindgen_malloc: (a: number, b: number) => number
  readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number
  readonly __externref_table_dealloc: (a: number) => void
  readonly __wbindgen_free: (a: number, b: number, c: number) => void
  readonly __externref_drop_slice: (a: number, b: number) => void
  readonly __wbindgen_start: () => void
}

export type SyncInitInput = BufferSource | WebAssembly.Module
/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init(
  module_or_path?:
    | { module_or_path: InitInput | Promise<InitInput> }
    | InitInput
    | Promise<InitInput>
): Promise<InitOutput>
