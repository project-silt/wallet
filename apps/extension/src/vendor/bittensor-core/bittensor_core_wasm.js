let wasm;

function addToExternrefTable0(obj) {
    const idx = wasm.__externref_table_alloc();
    wasm.__wbindgen_export_2.set(idx, obj);
    return idx;
}

function handleError(f, args) {
    try {
        return f.apply(this, args);
    } catch (e) {
        const idx = addToExternrefTable0(e);
        wasm.__wbindgen_exn_store(idx);
    }
}

let cachedUint8ArrayMemory0 = null;

function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });

cachedTextDecoder.decode();

const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(ptr, len) {
    numBytesDecoded += len;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
        cachedTextDecoder.decode();
        numBytesDecoded = len;
    }
    return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(ptr, len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

let cachedDataViewMemory0 = null;

function getDataViewMemory0() {
    if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || (cachedDataViewMemory0.buffer.detached === undefined && cachedDataViewMemory0.buffer !== wasm.memory.buffer)) {
        cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
    }
    return cachedDataViewMemory0;
}

let WASM_VECTOR_LEN = 0;

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    }
}

function passStringToWasm0(arg, malloc, realloc) {

    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }

    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_export_2.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

function passArrayJsValueToWasm0(array, malloc) {
    const ptr = malloc(array.length * 4, 4) >>> 0;
    for (let i = 0; i < array.length; i++) {
        const add = addToExternrefTable0(array[i]);
        getDataViewMemory0().setUint32(ptr + 4 * i, add, true);
    }
    WASM_VECTOR_LEN = array.length;
    return ptr;
}

function getArrayJsValueFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    const mem = getDataViewMemory0();
    const result = [];
    for (let i = ptr; i < ptr + 4 * len; i += 4) {
        result.push(wasm.__wbindgen_export_2.get(mem.getUint32(i, true)));
    }
    wasm.__externref_drop_slice(ptr, len);
    return result;
}
/**
 * The block at which a mortal era starts (its `birth`).
 * @param {any} period
 * @param {any} current
 * @returns {number}
 */
export function eraBirth(period, current) {
    const ret = wasm.eraBirth(period, current);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
}

/**
 * Derive the deterministic M-of-N multisig account for a signer set.
 *
 * Takes raw 32-byte public keys; returns `[accountId, sortedPublicKeys]`.
 * @param {Array<any>} signatories
 * @param {number} threshold
 * @returns {Array<any>}
 */
export function multisigAccountId(signatories, threshold) {
    const ret = wasm.multisigAccountId(signatories, threshold);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * Verify a signature against an SS58 address without holding the secret key.
 * @param {any} message
 * @param {Uint8Array} signature
 * @param {string} ss58_address
 * @param {CryptoType | null} [crypto_type]
 * @returns {boolean}
 */
export function verifySignature(message, signature, ss58_address, crypto_type) {
    const ptr0 = passArray8ToWasm0(signature, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passStringToWasm0(ss58_address, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.verifySignature(message, ptr0, len0, ptr1, len1, isLikeNone(crypto_type) ? 2 : crypto_type);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0] !== 0;
}

/**
 * Decode an SS58 address to its raw 32-byte public key.
 * @param {string} ss58_address
 * @returns {Uint8Array}
 */
export function ss58Decode(ss58_address) {
    const ptr0 = passStringToWasm0(ss58_address, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.ss58Decode(ptr0, len0);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v2;
}

/**
 * Encode a raw 32-byte public key as an SS58 address.
 * @param {Uint8Array} public_key
 * @param {number | null} [ss58_format]
 * @returns {string}
 */
export function ss58Encode(public_key, ss58_format) {
    let deferred3_0;
    let deferred3_1;
    try {
        const ptr0 = passArray8ToWasm0(public_key, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.ss58Encode(ptr0, len0, isLikeNone(ss58_format) ? 0xFFFFFF : ss58_format);
        var ptr2 = ret[0];
        var len2 = ret[1];
        if (ret[3]) {
            ptr2 = 0; len2 = 0;
            throw takeFromExternrefTable0(ret[2]);
        }
        deferred3_0 = ptr2;
        deferred3_1 = len2;
        return getStringFromWasm0(ptr2, len2);
    } finally {
        wasm.__wbindgen_free(deferred3_0, deferred3_1, 1);
    }
}

/**
 * Verify an ML-DSA/Falcon authorization envelope against independently
 * resolved authority (descriptor, generation and 64-byte commitment).
 * @param {Uint8Array} proof
 * @param {Uint8Array} payload
 * @param {Uint8Array} descriptor
 * @param {bigint} generation
 * @param {Uint8Array} expected_commitment
 * @returns {boolean}
 */
export function verifyMldsaAuthorization(proof, payload, descriptor, generation, expected_commitment) {
    const ptr0 = passArray8ToWasm0(proof, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(payload, wasm.__wbindgen_malloc);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(descriptor, wasm.__wbindgen_malloc);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passArray8ToWasm0(expected_commitment, wasm.__wbindgen_malloc);
    const len3 = WASM_VECTOR_LEN;
    const ret = wasm.verifyMldsaAuthorization(ptr0, len0, ptr1, len1, ptr2, len2, generation, ptr3, len3);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0] !== 0;
}

/**
 * Decode a hashed/ML-DSA receiving address back to its public descriptor.
 * @param {string} address
 * @returns {Uint8Array}
 */
export function decodeHashedReceivingAddress(address) {
    const ptr0 = passStringToWasm0(address, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.decodeHashedReceivingAddress(ptr0, len0);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v2;
}

/**
 * Decode a Silt receiving address (`silt_…`: 61 characters for a classical hashed account,
 * 104 for ML-DSA-65 or Falcon) into its account descriptor, checking prefix, length, encoding
 * and checksum. Other prefixes (`tao_`, `bth1_`, `bth2_`) are refused. Pass the result to
 * `Keypair.fromHashedDescriptor` for the account's SS58 address. Added for Silt Wallet (D3).
 * @param {string} address
 * @returns {Uint8Array}
 */
export function decodeReceivingAddress(address) {
    const ptr0 = passStringToWasm0(address, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.decodeReceivingAddress(ptr0, len0);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v2;
}

/**
 * The RFC-0078 metadata digest: the 32-byte hash signed via the
 * `CheckMetadataHash` extension.
 * @param {Uint8Array} metadata_bytes
 * @param {number} spec_version
 * @param {string} spec_name
 * @param {number | null} [base58_prefix]
 * @param {number | null} [decimals]
 * @param {string | null} [token_symbol]
 * @returns {Uint8Array}
 */
export function metadataDigest(metadata_bytes, spec_version, spec_name, base58_prefix, decimals, token_symbol) {
    const ptr0 = passArray8ToWasm0(metadata_bytes, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passStringToWasm0(spec_name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len1 = WASM_VECTOR_LEN;
    var ptr2 = isLikeNone(token_symbol) ? 0 : passStringToWasm0(token_symbol, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    var len2 = WASM_VECTOR_LEN;
    const ret = wasm.metadataDigest(ptr0, len0, spec_version, ptr1, len1, isLikeNone(base58_prefix) ? 0xFFFFFF : base58_prefix, isLikeNone(decimals) ? 0xFFFFFF : decimals, ptr2, len2);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v4 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v4;
}

/**
 * The SCALE-encoded metadata proof an offline signer decodes on-device
 * (appended after the signature payload when signing).
 * @param {Uint8Array} call_data
 * @param {Uint8Array} included_in_extrinsic
 * @param {Uint8Array} included_in_signed_data
 * @param {Uint8Array} metadata_bytes
 * @param {number} spec_version
 * @param {string} spec_name
 * @param {number | null} [base58_prefix]
 * @param {number | null} [decimals]
 * @param {string | null} [token_symbol]
 * @returns {Uint8Array}
 */
export function generateExtrinsicProof(call_data, included_in_extrinsic, included_in_signed_data, metadata_bytes, spec_version, spec_name, base58_prefix, decimals, token_symbol) {
    const ptr0 = passArray8ToWasm0(call_data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(included_in_extrinsic, wasm.__wbindgen_malloc);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(included_in_signed_data, wasm.__wbindgen_malloc);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passArray8ToWasm0(metadata_bytes, wasm.__wbindgen_malloc);
    const len3 = WASM_VECTOR_LEN;
    const ptr4 = passStringToWasm0(spec_name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len4 = WASM_VECTOR_LEN;
    var ptr5 = isLikeNone(token_symbol) ? 0 : passStringToWasm0(token_symbol, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    var len5 = WASM_VECTOR_LEN;
    const ret = wasm.generateExtrinsicProof(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, spec_version, ptr4, len4, isLikeNone(base58_prefix) ? 0xFFFFFF : base58_prefix, isLikeNone(decimals) ? 0xFFFFFF : decimals, ptr5, len5);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v7 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v7;
}

/**
 * This binding crate's version (mirrors the Python binding's
 * `__core_version__`, which likewise reports the binding, not the core).
 * @returns {string}
 */
export function coreVersion() {
    let deferred1_0;
    let deferred1_1;
    try {
        const ret = wasm.coreVersion();
        deferred1_0 = ret[0];
        deferred1_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
}

let cachedUint16ArrayMemory0 = null;

function getUint16ArrayMemory0() {
    if (cachedUint16ArrayMemory0 === null || cachedUint16ArrayMemory0.byteLength === 0) {
        cachedUint16ArrayMemory0 = new Uint16Array(wasm.memory.buffer);
    }
    return cachedUint16ArrayMemory0;
}

function passArray16ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 2, 2) >>> 0;
    getUint16ArrayMemory0().set(arg, ptr / 2);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}
/**
 * Timelock-encrypted weights commitment using the stateful epoch model
 * (v2): simulates the chain's block pipeline to find the reveal block, then
 * encrypts to the drand round covering it. Returns `[ciphertext, round]`.
 * @param {Uint16Array} uids
 * @param {Uint16Array} weights
 * @param {any} version_key
 * @param {any} last_epoch_block
 * @param {any} pending_epoch_at
 * @param {any} subnet_epoch_index
 * @param {number} tempo
 * @param {any} blocks_since_last_step
 * @param {any} current_block
 * @param {any} subnet_reveal_period_epochs
 * @param {number} block_time
 * @param {Uint8Array} hotkey
 * @returns {Array<any>}
 */
export function getEncryptedCommitV2(uids, weights, version_key, last_epoch_block, pending_epoch_at, subnet_epoch_index, tempo, blocks_since_last_step, current_block, subnet_reveal_period_epochs, block_time, hotkey) {
    const ptr0 = passArray16ToWasm0(uids, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray16ToWasm0(weights, wasm.__wbindgen_malloc);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(hotkey, wasm.__wbindgen_malloc);
    const len2 = WASM_VECTOR_LEN;
    const ret = wasm.getEncryptedCommitV2(ptr0, len0, ptr1, len1, version_key, last_epoch_block, pending_epoch_at, subnet_epoch_index, tempo, blocks_since_last_step, current_block, subnet_reveal_period_epochs, block_time, ptr2, len2);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * Encrypt a string commitment to the round `blocksUntilReveal` blocks from
 * now. Returns `[ciphertext, round]`.
 * @param {string} data
 * @param {any} blocks_until_reveal
 * @param {number | null} [block_time]
 * @returns {Array<any>}
 */
export function getEncryptedCommitment(data, blocks_until_reveal, block_time) {
    const ptr0 = passStringToWasm0(data, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.getEncryptedCommitment(ptr0, len0, blocks_until_reveal, !isLikeNone(block_time), isLikeNone(block_time) ? 0 : block_time);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * Encrypt binary data to the round `nBlocks` blocks from now, wrapped in
 * the `UserData` envelope carrying the reveal round. Returns
 * `[ciphertext, round]`.
 * @param {Uint8Array} data
 * @param {any} n_blocks
 * @param {number | null} [block_time]
 * @returns {Array<any>}
 */
export function encrypt(data, n_blocks, block_time) {
    const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.encrypt(ptr0, len0, n_blocks, !isLikeNone(block_time), isLikeNone(block_time) ? 0 : block_time);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * Encrypt binary data to a specific drand reveal round, wrapped in the
 * `UserData` envelope. Returns `[ciphertext, round]`.
 * @param {Uint8Array} data
 * @param {any} reveal_round
 * @returns {Array<any>}
 */
export function encryptAtRound(data, reveal_round) {
    const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.encryptAtRound(ptr0, len0, reveal_round);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return takeFromExternrefTable0(ret[0]);
}

/**
 * The drand reveal round a `UserData` envelope was encrypted to. The shell
 * fetches this round's BLS signature and calls `decryptWithSignature`.
 * @param {Uint8Array} encrypted_data
 * @returns {number}
 */
export function revealRound(encrypted_data) {
    const ptr0 = passArray8ToWasm0(encrypted_data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.revealRound(ptr0, len0);
    if (ret[2]) {
        throw takeFromExternrefTable0(ret[1]);
    }
    return ret[0];
}

/**
 * Inner compressed TLE ciphertext from a `UserData` envelope, for
 * `Commitments.set_commitment` `TimelockEncrypted.encrypted`.
 * @param {Uint8Array} encrypted_data
 * @returns {Uint8Array}
 */
export function innerCiphertext(encrypted_data) {
    const ptr0 = passArray8ToWasm0(encrypted_data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.innerCiphertext(ptr0, len0);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v2 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v2;
}

/**
 * Decrypt a `UserData` envelope with an already-fetched signature (hex).
 * @param {Uint8Array} encrypted_data
 * @param {string} signature_hex
 * @returns {Uint8Array}
 */
export function decryptWithSignature(encrypted_data, signature_hex) {
    const ptr0 = passArray8ToWasm0(encrypted_data, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passStringToWasm0(signature_hex, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.decryptWithSignature(ptr0, len0, ptr1, len1);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v3 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v3;
}

/**
 * Encrypt data using ML-KEM-768 + XChaCha20Poly1305. The public key is
 * rotated every block and can be queried from the NextKey storage item.
 * @param {Uint8Array} pk_bytes
 * @param {Uint8Array} plaintext
 * @param {boolean | null} [include_key_hash]
 * @returns {Uint8Array}
 */
export function encryptMlkem768(pk_bytes, plaintext, include_key_hash) {
    const ptr0 = passArray8ToWasm0(pk_bytes, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(plaintext, wasm.__wbindgen_malloc);
    const len1 = WASM_VECTOR_LEN;
    const ret = wasm.encryptMlkem768(ptr0, len0, ptr1, len1, isLikeNone(include_key_hash) ? 0xFFFFFF : include_key_hash ? 1 : 0);
    if (ret[3]) {
        throw takeFromExternrefTable0(ret[2]);
    }
    var v3 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v3;
}

/**
 * The KDF identifier used by ML-KEM encryption.
 * @returns {Uint8Array}
 */
export function mlkemKdfId() {
    const ret = wasm.mlkemKdfId();
    var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v1;
}

/**
 * Crypto type codes, matching the py-substrate-interface / btwallet
 * convention (`CRYPTO_ED25519 = 0`, `CRYPTO_SR25519 = 1`).
 * @enum {0 | 1 | 4 | 6 | 7 | 8 | 9 | 10 | 11 | 12}
 */
export const CryptoType = Object.freeze({
    Ed25519: 0, "0": "Ed25519",
    Sr25519: 1, "1": "Sr25519",
    Hashed: 4, "4": "Hashed",
    HashedEd25519: 6, "6": "HashedEd25519",
    /**
     * Rotating (registered) ML-DSA-65 account: HashedAccounts profile 4.
     */
    MlDsa65: 7, "7": "MlDsa65",
    /**
     * Registration-free fixed ML-DSA-65 account: profile 5.
     */
    MlDsa65Fixed: 8, "8": "MlDsa65Fixed",
    /**
     * Fixed Falcon-512 (profile 7) and rotating Falcon-512 (profile 6).
     */
    Falcon512: 9, "9": "Falcon512",
    Falcon512Hashed: 10, "10": "Falcon512Hashed",
    /**
     * Fixed Falcon-1024 (profile 9) and rotating Falcon-1024 (profile 8).
     */
    Falcon1024: 11, "11": "Falcon1024",
    Falcon1024Hashed: 12, "12": "Falcon1024Hashed",
});

const KeypairFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_keypair_free(ptr >>> 0, 1));
/**
 * An sr25519 or ed25519 keypair backed by the workspace's sp-core.
 */
export class Keypair {

    static __wrap(ptr) {
        ptr = ptr >>> 0;
        const obj = Object.create(Keypair.prototype);
        obj.__wbg_ptr = ptr;
        KeypairFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }

    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        KeypairFinalization.unregister(this);
        return ptr;
    }

    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_keypair_free(ptr, 0);
    }
    /**
     * Public-only keypair from an SS58 address and/or raw public key bytes.
     * @param {string | null} [ss58_address]
     * @param {Uint8Array | null} [public_key]
     * @param {CryptoType | null} [crypto_type]
     * @param {number | null} [ss58_format]
     */
    constructor(ss58_address, public_key, crypto_type, ss58_format) {
        var ptr0 = isLikeNone(ss58_address) ? 0 : passStringToWasm0(ss58_address, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        var len0 = WASM_VECTOR_LEN;
        var ptr1 = isLikeNone(public_key) ? 0 : passArray8ToWasm0(public_key, wasm.__wbindgen_malloc);
        var len1 = WASM_VECTOR_LEN;
        const ret = wasm.keypair_new(ptr0, len0, ptr1, len1, isLikeNone(crypto_type) ? 2 : crypto_type, isLikeNone(ss58_format) ? 0xFFFFFF : ss58_format);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0] >>> 0;
        KeypairFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Derive a keypair from a BIP39 mnemonic (with optional password).
     * @param {string} mnemonic
     * @param {CryptoType | null} [crypto_type]
     * @param {string | null} [password]
     * @param {string | null} [account_type]
     * @returns {Keypair}
     */
    static fromMnemonic(mnemonic, crypto_type, password, account_type) {
        const ptr0 = passStringToWasm0(mnemonic, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        var ptr1 = isLikeNone(password) ? 0 : passStringToWasm0(password, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        var len1 = WASM_VECTOR_LEN;
        var ptr2 = isLikeNone(account_type) ? 0 : passStringToWasm0(account_type, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        var len2 = WASM_VECTOR_LEN;
        const ret = wasm.keypair_fromMnemonic(ptr0, len0, isLikeNone(crypto_type) ? 2 : crypto_type, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return Keypair.__wrap(ret[0]);
    }
    /**
     * @returns {string}
     */
    get accountType() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.keypair_accountType(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {string}
     */
    get signingScheme() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.keypair_signingScheme(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * Derive a keypair from a 32-byte seed.
     * @param {Uint8Array} seed
     * @param {CryptoType | null} [crypto_type]
     * @param {string | null} [account_type]
     * @returns {Keypair}
     */
    static fromSeed(seed, crypto_type, account_type) {
        const ptr0 = passArray8ToWasm0(seed, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        var ptr1 = isLikeNone(account_type) ? 0 : passStringToWasm0(account_type, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        var len1 = WASM_VECTOR_LEN;
        const ret = wasm.keypair_fromSeed(ptr0, len0, isLikeNone(crypto_type) ? 2 : crypto_type, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return Keypair.__wrap(ret[0]);
    }
    /**
     * Derive a keypair from a secret URI (e.g. `//Alice` or
     * `<mnemonic>//hard/soft`).
     * @param {string} uri
     * @param {CryptoType | null} [crypto_type]
     * @returns {Keypair}
     */
    static fromUri(uri, crypto_type) {
        const ptr0 = passStringToWasm0(uri, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.keypair_fromUri(ptr0, len0, isLikeNone(crypto_type) ? 2 : crypto_type);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return Keypair.__wrap(ret[0]);
    }
    /**
     * Derive a keypair from a hex-encoded private key or seed bytes.
     * @param {string} private_key
     * @param {CryptoType | null} [crypto_type]
     * @param {string | null} [account_type]
     * @returns {Keypair}
     */
    static fromPrivateKey(private_key, crypto_type, account_type) {
        const ptr0 = passStringToWasm0(private_key, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        var ptr1 = isLikeNone(account_type) ? 0 : passStringToWasm0(account_type, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        var len1 = WASM_VECTOR_LEN;
        const ret = wasm.keypair_fromPrivateKey(ptr0, len0, isLikeNone(crypto_type) ? 2 : crypto_type, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return Keypair.__wrap(ret[0]);
    }
    /**
     * Restore a watch-only rotating account, including its stable identity.
     * @param {Uint8Array} descriptor
     * @param {number | null} [ss58_format]
     * @returns {Keypair}
     */
    static fromHashedDescriptor(descriptor, ss58_format) {
        const ptr0 = passArray8ToWasm0(descriptor, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.keypair_fromHashedDescriptor(ptr0, len0, isLikeNone(ss58_format) ? 0xFFFFFF : ss58_format);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return Keypair.__wrap(ret[0]);
    }
    /**
     * Select the generation read from chain without mutating the wallet.
     * @param {bigint} generation
     * @returns {Keypair}
     */
    atGeneration(generation) {
        const ret = wasm.keypair_atGeneration(this.__wbg_ptr, generation);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return Keypair.__wrap(ret[0]);
    }
    /**
     * @returns {Uint8Array}
     */
    get hashedDescriptor() {
        const ret = wasm.keypair_hashedDescriptor(this.__wbg_ptr);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * Signing generation this view is pinned to (see `atGeneration`).
     * @returns {bigint}
     */
    get hashedGeneration() {
        const ret = wasm.keypair_hashedGeneration(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return BigInt.asUintN(64, ret[0]);
    }
    /**
     * Current-generation signing public key (1952 bytes for ML-DSA-65).
     * @returns {Uint8Array}
     */
    get hashedSigningPublicKey() {
        const ret = wasm.keypair_hashedSigningPublicKey(this.__wbg_ptr);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * @returns {Uint8Array}
     */
    get hashedNextCommitment() {
        const ret = wasm.keypair_hashedNextCommitment(this.__wbg_ptr);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * @param {bigint} generation
     * @returns {Uint8Array}
     */
    hashedCommitment(generation) {
        const ret = wasm.keypair_hashedCommitment(this.__wbg_ptr, generation);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * Sign a complete, unshortened ML-DSA payload; returns the canonical
     * MlDsaSignerAddress envelope.
     * @param {Uint8Array} payload
     * @returns {Uint8Array}
     */
    signMldsa(payload) {
        const ptr0 = passArray8ToWasm0(payload, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.keypair_signMldsa(this.__wbg_ptr, ptr0, len0);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v2 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v2;
    }
    /**
     * @returns {Uint8Array}
     */
    get hashedCurrentCommitment() {
        const ret = wasm.keypair_hashedCurrentCommitment(this.__wbg_ptr);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * @returns {string}
     */
    hashedReceivingAddress() {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.keypair_hashedReceivingAddress(this.__wbg_ptr);
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * Sign a fully composed standard v4 payload for a rotating account.
     * @param {Uint8Array} implication
     * @returns {Uint8Array}
     */
    signHashed(implication) {
        const ptr0 = passArray8ToWasm0(implication, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.keypair_signHashed(this.__wbg_ptr, ptr0, len0);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v2 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v2;
    }
    /**
     * Generate a fresh mnemonic with `nWords` (12/15/18/21/24; default 12).
     * @param {number | null} [n_words]
     * @returns {string}
     */
    static generateMnemonic(n_words) {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.keypair_generateMnemonic(isLikeNone(n_words) ? 0x100000001 : (n_words) >>> 0);
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * @returns {number}
     */
    get cryptoType() {
        const ret = wasm.keypair_cryptoType(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint8Array}
     */
    get publicKey() {
        const ret = wasm.keypair_publicKey(this.__wbg_ptr);
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * @returns {string}
     */
    get ss58Address() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.keypair_ss58Address(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {number}
     */
    get ss58Format() {
        const ret = wasm.keypair_ss58Format(this.__wbg_ptr);
        return ret;
    }
    /**
     * Sign a message (Uint8Array, `0x`-hex string, or UTF-8 string);
     * returns the raw 64-byte signature.
     * @param {any} message
     * @returns {Uint8Array}
     */
    sign(message) {
        const ret = wasm.keypair_sign(this.__wbg_ptr, message);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * Verify a signature. Matches btwallet's `<Bytes>` wrapping fallback.
     * @param {any} message
     * @param {Uint8Array} signature
     * @returns {boolean}
     */
    verify(message, signature) {
        const ptr0 = passArray8ToWasm0(signature, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.keypair_verify(this.__wbg_ptr, message, ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return ret[0] !== 0;
    }
}
if (Symbol.dispose) Keypair.prototype[Symbol.dispose] = Keypair.prototype.free;

const RuntimeFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_runtime_free(ptr >>> 0, 1));
/**
 * One runtime's complete metadata view and SCALE codec, parsed once from
 * the raw `MetadataVersioned` bytes the transport downloads and caches.
 */
export class Runtime {

    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        RuntimeFinalization.unregister(this);
        return ptr;
    }

    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_runtime_free(ptr, 0);
    }
    /**
     * Parse a raw `MetadataVersioned` blob (magic `meta` + version byte +
     * V14/V15 payload).
     * @param {Uint8Array} metadata_bytes
     * @param {number} spec_version
     * @param {number} transaction_version
     * @param {number | null} [ss58_format]
     */
    constructor(metadata_bytes, spec_version, transaction_version, ss58_format) {
        const ptr0 = passArray8ToWasm0(metadata_bytes, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_new(ptr0, len0, spec_version, transaction_version, isLikeNone(ss58_format) ? 0xFFFFFF : ss58_format);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0] >>> 0;
        RuntimeFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    get specVersion() {
        const ret = wasm.runtime_specVersion(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    get transactionVersion() {
        const ret = wasm.runtime_transactionVersion(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    get ss58Format() {
        const ret = wasm.runtime_ss58Format(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {boolean}
     */
    get isV15() {
        const ret = wasm.runtime_isV15(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {number}
     */
    get extrinsicVersion() {
        const ret = wasm.runtime_extrinsicVersion(this.__wbg_ptr);
        return ret;
    }
    /**
     * Decode SCALE `data` as `typeString`, returning plain JS values.
     * @param {string} type_string
     * @param {Uint8Array} data
     * @param {boolean | null} [strict]
     * @returns {any}
     */
    decode(type_string, data, strict) {
        const ptr0 = passStringToWasm0(type_string, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_decode(this.__wbg_ptr, ptr0, len0, ptr1, len1, isLikeNone(strict) ? 0xFFFFFF : strict ? 1 : 0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Bulk decode. Type specs resolve once per distinct string; one FFI
     * crossing per page instead of one per entry.
     * @param {string[]} type_strings
     * @param {Array<any>} datas
     * @returns {Array<any>}
     */
    batchDecode(type_strings, datas) {
        const ptr0 = passArrayJsValueToWasm0(type_strings, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_batchDecode(this.__wbg_ptr, ptr0, len0, datas);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * SCALE-encode `value` as `typeString`.
     * @param {string} type_string
     * @param {any} value
     * @returns {Uint8Array}
     */
    encode(type_string, value) {
        const ptr0 = passStringToWasm0(type_string, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_encode(this.__wbg_ptr, ptr0, len0, value);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v2 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v2;
    }
    /**
     * Portable-registry type id for a named type, or undefined.
     * @param {string} name
     * @returns {number | undefined}
     */
    typeIdOf(name) {
        const ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_typeIdOf(this.__wbg_ptr, ptr0, len0);
        return ret === 0x100000001 ? undefined : ret;
    }
    /**
     * @param {number} id
     * @returns {string | undefined}
     */
    typeNameOf(id) {
        const ret = wasm.runtime_typeNameOf(this.__wbg_ptr, id);
        let v1;
        if (ret[0] !== 0) {
            v1 = getStringFromWasm0(ret[0], ret[1]).slice();
            wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        }
        return v1;
    }
    /**
     * The portable registry as a JSON string (for registry-walking tooling).
     * @returns {string}
     */
    registryJson() {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.runtime_registryJson(this.__wbg_ptr);
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * Compose a call to raw SCALE bytes. Params may embed pre-composed
     * calls as `Uint8Array` (Sudo, batches, proxies).
     * @param {string} module
     * @param {string} _function
     * @param {any} params
     * @returns {Uint8Array}
     */
    composeCall(module, _function, params) {
        const ptr0 = passStringToWasm0(module, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(_function, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_composeCall(this.__wbg_ptr, ptr0, len0, ptr1, len1, params);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v3 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v3;
    }
    /**
     * Decode raw call bytes into the plain call object
     * (`call_module`/`call_function`/`call_args`/`call_hash`).
     * @param {Uint8Array} data
     * @returns {any}
     */
    decodeCall(data) {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_decodeCall(this.__wbg_ptr, ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Storage-item metadata, or throws NotInRuntimeError.
     * @param {string} pallet
     * @param {string} storage_function
     * @returns {any}
     */
    storageEntry(pallet, storage_function) {
        const ptr0 = passStringToWasm0(pallet, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(storage_function, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_storageEntry(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The 32-byte item prefix (`twox128(prefix) ++ twox128(name)`).
     * @param {string} pallet
     * @param {string} storage_function
     * @returns {Uint8Array}
     */
    storagePrefix(pallet, storage_function) {
        const ptr0 = passStringToWasm0(pallet, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(storage_function, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_storagePrefix(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v3 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v3;
    }
    /**
     * The full storage key for one item (params may be a partial prefix).
     * @param {string} pallet
     * @param {string} storage_function
     * @param {Array<any>} params
     * @returns {Uint8Array}
     */
    storageKey(pallet, storage_function, params) {
        const ptr0 = passStringToWasm0(pallet, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(storage_function, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_storageKey(this.__wbg_ptr, ptr0, len0, ptr1, len1, params);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v3 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v3;
    }
    /**
     * Keys for many parameter sets of one item; takes an array of
     * parameter arrays, returns an array of `Uint8Array`s.
     * @param {string} pallet
     * @param {string} storage_function
     * @param {Array<any>} params_list
     * @returns {Array<any>}
     */
    storageKeyBatch(pallet, storage_function, params_list) {
        const ptr0 = passStringToWasm0(pallet, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(storage_function, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_storageKeyBatch(this.__wbg_ptr, ptr0, len0, ptr1, len1, params_list);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Recover the free map-key components from one full storage key
     * (`fixed` leading params were part of the queried prefix).
     * @param {string} pallet
     * @param {string} storage_function
     * @param {Uint8Array} key
     * @param {number | null} [fixed]
     * @returns {Array<any>}
     */
    decodeStorageKeyParams(pallet, storage_function, key, fixed) {
        const ptr0 = passStringToWasm0(pallet, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(storage_function, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ptr2 = passArray8ToWasm0(key, wasm.__wbindgen_malloc);
        const len2 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_decodeStorageKeyParams(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, isLikeNone(fixed) ? 0x100000001 : (fixed) >>> 0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Decode one page of a storage map in a single crossing: recover the
     * free key components from each full storage key and decode each value.
     * Returns `[key, value]` pairs; a single free key yields a scalar key,
     * multiple yield an array.
     * @param {string} pallet
     * @param {string} storage_function
     * @param {Array<any>} raw_keys
     * @param {Array<any>} raw_values
     * @param {number | null} [fixed]
     * @returns {Array<any>}
     */
    decodeMapPairs(pallet, storage_function, raw_keys, raw_values, fixed) {
        const ptr0 = passStringToWasm0(pallet, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(storage_function, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_decodeMapPairs(this.__wbg_ptr, ptr0, len0, ptr1, len1, raw_keys, raw_values, isLikeNone(fixed) ? 0x100000001 : (fixed) >>> 0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Like `decodeMapPairs`, but takes the raw `state_queryStorageAt`
     * change tuples as `[keyHex, valueHex | null]` pairs (`null` values —
     * keys deleted between the key listing and the value fetch — are
     * skipped).
     * @param {string} pallet
     * @param {string} storage_function
     * @param {Array<any>} changes
     * @param {number | null} [fixed]
     * @returns {Array<any>}
     */
    decodeMapChanges(pallet, storage_function, changes, fixed) {
        const ptr0 = passStringToWasm0(pallet, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(storage_function, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_decodeMapChanges(this.__wbg_ptr, ptr0, len0, ptr1, len1, changes, isLikeNone(fixed) ? 0x100000001 : (fixed) >>> 0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Decoded value of a pallet constant, or undefined when it does not
     * exist.
     * @param {string} module
     * @param {string} name
     * @returns {any}
     */
    constant(module, name) {
        const ptr0 = passStringToWasm0(module, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_constant(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * `[name, docs]` for a dispatch module error.
     * @param {number} module_index
     * @param {number} error_index
     * @returns {Array<any>}
     */
    moduleError(module_index, error_index) {
        const ret = wasm.runtime_moduleError(this.__wbg_ptr, module_index, error_index);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Ordered identifiers of the runtime's signed extensions.
     * @returns {string[]}
     */
    signedExtensionIdentifiers() {
        const ret = wasm.runtime_signedExtensionIdentifiers(this.__wbg_ptr);
        var v1 = getArrayJsValueFromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * Era bytes for `"00"` or `{period: N, phase/current: M}`.
     * @param {any} era
     * @returns {Uint8Array}
     */
    encodeEra(era) {
        const ret = wasm.runtime_encodeEra(this.__wbg_ptr, era);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * The signature payload split at its wire seams:
     * `[includedInExtrinsic, includedInSignedData]`.
     * @param {any} era
     * @param {any} nonce
     * @param {any} tip
     * @param {any} tip_asset_id
     * @param {Uint8Array} genesis_hash
     * @param {Uint8Array} era_block_hash
     * @param {Uint8Array | null} [metadata_hash]
     * @returns {Array<any>}
     */
    signaturePayloadParts(era, nonce, tip, tip_asset_id, genesis_hash, era_block_hash, metadata_hash) {
        const ptr0 = passArray8ToWasm0(genesis_hash, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passArray8ToWasm0(era_block_hash, wasm.__wbindgen_malloc);
        const len1 = WASM_VECTOR_LEN;
        var ptr2 = isLikeNone(metadata_hash) ? 0 : passArray8ToWasm0(metadata_hash, wasm.__wbindgen_malloc);
        var len2 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_signaturePayloadParts(this.__wbg_ptr, era, nonce, tip, tip_asset_id, ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The exact bytes a signer signs for the given raw call (blake2b-hashed
     * when longer than 256 bytes, per the Substrate convention).
     * @param {Uint8Array} call_data
     * @param {any} era
     * @param {any} nonce
     * @param {any} tip
     * @param {any} tip_asset_id
     * @param {Uint8Array} genesis_hash
     * @param {Uint8Array} era_block_hash
     * @param {Uint8Array | null} [metadata_hash]
     * @returns {Uint8Array}
     */
    signaturePayload(call_data, era, nonce, tip, tip_asset_id, genesis_hash, era_block_hash, metadata_hash) {
        const ptr0 = passArray8ToWasm0(call_data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passArray8ToWasm0(genesis_hash, wasm.__wbindgen_malloc);
        const len1 = WASM_VECTOR_LEN;
        const ptr2 = passArray8ToWasm0(era_block_hash, wasm.__wbindgen_malloc);
        const len2 = WASM_VECTOR_LEN;
        var ptr3 = isLikeNone(metadata_hash) ? 0 : passArray8ToWasm0(metadata_hash, wasm.__wbindgen_malloc);
        var len3 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_signaturePayload(this.__wbg_ptr, ptr0, len0, era, nonce, tip, tip_asset_id, ptr1, len1, ptr2, len2, ptr3, len3);
        if (ret[3]) {
            throw takeFromExternrefTable0(ret[2]);
        }
        var v5 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v5;
    }
    /**
     * Assemble the full signed extrinsic; returns `[bytes, hash]`.
     * @param {Uint8Array} call_data
     * @param {Uint8Array} public_key
     * @param {Uint8Array} signature
     * @param {number} signature_version
     * @param {any} era
     * @param {any} nonce
     * @param {any} tip
     * @param {any} tip_asset_id
     * @param {boolean | null} [metadata_hash_enabled]
     * @returns {Array<any>}
     */
    encodeSignedExtrinsic(call_data, public_key, signature, signature_version, era, nonce, tip, tip_asset_id, metadata_hash_enabled) {
        const ptr0 = passArray8ToWasm0(call_data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passArray8ToWasm0(public_key, wasm.__wbindgen_malloc);
        const len1 = WASM_VECTOR_LEN;
        const ptr2 = passArray8ToWasm0(signature, wasm.__wbindgen_malloc);
        const len2 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_encodeSignedExtrinsic(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, signature_version, era, nonce, tip, tip_asset_id, isLikeNone(metadata_hash_enabled) ? 0xFFFFFF : metadata_hash_enabled ? 1 : 0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * Decode one raw extrinsic into its plain value object.
     * @param {Uint8Array} data
     * @param {boolean | null} [strict]
     * @returns {any}
     */
    decodeExtrinsic(data, strict) {
        const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.runtime_decodeExtrinsic(this.__wbg_ptr, ptr0, len0, isLikeNone(strict) ? 0xFFFFFF : strict ? 1 : 0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * `{api: {method: {name, inputs: [[name, typeString]], output,
     * docs}}}` from V15 metadata (empty for V14).
     * @returns {any}
     */
    runtimeApiMap() {
        const ret = wasm.runtime_runtimeApiMap(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
    /**
     * The codegen IR: `{specVersion, pallets: [...], runtimeApis: [...]}`
     * with call args/docs, indexed errors, storage entries (name + value
     * type identity), and constant names.
     * @returns {any}
     */
    metadataIr() {
        const ret = wasm.runtime_metadataIr(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return takeFromExternrefTable0(ret[0]);
    }
}
if (Symbol.dispose) Runtime.prototype[Symbol.dispose] = Runtime.prototype.free;

const EXPECTED_RESPONSE_TYPES = new Set(['basic', 'cors', 'default']);

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);

            } catch (e) {
                const validResponse = module.ok && EXPECTED_RESPONSE_TYPES.has(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else {
                    throw e;
                }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);

    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };

        } else {
            return instance;
        }
    }
}

function __wbg_get_imports() {
    const imports = {};
    imports.wbg = {};
    imports.wbg.__wbg_BigInt_40a77d45cca49470 = function() { return handleError(function (arg0) {
        const ret = BigInt(arg0);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_call_13410aac570ffff7 = function() { return handleError(function (arg0, arg1) {
        const ret = arg0.call(arg1);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_call_a5400b25a865cfd8 = function() { return handleError(function (arg0, arg1, arg2) {
        const ret = arg0.call(arg1, arg2);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_crypto_86f2631e91b51511 = function(arg0) {
        const ret = arg0.crypto;
        return ret;
    };
    imports.wbg.__wbg_defineProperty_1afba89a75bc184f = function(arg0, arg1, arg2) {
        const ret = Object.defineProperty(arg0, arg1, arg2);
        return ret;
    };
    imports.wbg.__wbg_entries_2be2f15bd5554996 = function(arg0) {
        const ret = Object.entries(arg0);
        return ret;
    };
    imports.wbg.__wbg_entries_7a842f4caac72cb9 = function(arg0) {
        const ret = arg0.entries();
        return ret;
    };
    imports.wbg.__wbg_from_88bc52ce20ba6318 = function(arg0) {
        const ret = Array.from(arg0);
        return ret;
    };
    imports.wbg.__wbg_getRandomValues_b3f15fcbfabb0f8b = function() { return handleError(function (arg0, arg1) {
        arg0.getRandomValues(arg1);
    }, arguments) };
    imports.wbg.__wbg_get_0da715ceaecea5c8 = function(arg0, arg1) {
        const ret = arg0[arg1 >>> 0];
        return ret;
    };
    imports.wbg.__wbg_instanceof_Map_ebb01a5b6b5ffd0b = function(arg0) {
        let result;
        try {
            result = arg0 instanceof Map;
        } catch (_) {
            result = false;
        }
        const ret = result;
        return ret;
    };
    imports.wbg.__wbg_instanceof_Uint8Array_9a8378d955933db7 = function(arg0) {
        let result;
        try {
            result = arg0 instanceof Uint8Array;
        } catch (_) {
            result = false;
        }
        const ret = result;
        return ret;
    };
    imports.wbg.__wbg_isArray_030cce220591fb41 = function(arg0) {
        const ret = Array.isArray(arg0);
        return ret;
    };
    imports.wbg.__wbg_length_186546c51cd61acd = function(arg0) {
        const ret = arg0.length;
        return ret;
    };
    imports.wbg.__wbg_length_6bb7e81f9d7713e4 = function(arg0) {
        const ret = arg0.length;
        return ret;
    };
    imports.wbg.__wbg_msCrypto_d562bbe83e0d4b91 = function(arg0) {
        const ret = arg0.msCrypto;
        return ret;
    };
    imports.wbg.__wbg_new_19c25a3f2fa63a02 = function() {
        const ret = new Object();
        return ret;
    };
    imports.wbg.__wbg_new_1f3a344cf3123716 = function() {
        const ret = new Array();
        return ret;
    };
    imports.wbg.__wbg_new_2ff1f68f3676ea53 = function() {
        const ret = new Map();
        return ret;
    };
    imports.wbg.__wbg_new_da9dc54c5db29dfa = function(arg0, arg1) {
        const ret = new Error(getStringFromWasm0(arg0, arg1));
        return ret;
    };
    imports.wbg.__wbg_newfromslice_074c56947bd43469 = function(arg0, arg1) {
        const ret = new Uint8Array(getArrayU8FromWasm0(arg0, arg1));
        return ret;
    };
    imports.wbg.__wbg_newnoargs_254190557c45b4ec = function(arg0, arg1) {
        const ret = new Function(getStringFromWasm0(arg0, arg1));
        return ret;
    };
    imports.wbg.__wbg_newwithlength_a167dcc7aaa3ba77 = function(arg0) {
        const ret = new Uint8Array(arg0 >>> 0);
        return ret;
    };
    imports.wbg.__wbg_node_e1f24f89a7336c2e = function(arg0) {
        const ret = arg0.node;
        return ret;
    };
    imports.wbg.__wbg_now_1e80617bcee43265 = function() {
        const ret = Date.now();
        return ret;
    };
    imports.wbg.__wbg_process_3975fd6c72f520aa = function(arg0) {
        const ret = arg0.process;
        return ret;
    };
    imports.wbg.__wbg_prototypesetcall_3d4a26c1ed734349 = function(arg0, arg1, arg2) {
        Uint8Array.prototype.set.call(getArrayU8FromWasm0(arg0, arg1), arg2);
    };
    imports.wbg.__wbg_push_330b2eb93e4e1212 = function(arg0, arg1) {
        const ret = arg0.push(arg1);
        return ret;
    };
    imports.wbg.__wbg_randomFillSync_f8c153b79f285817 = function() { return handleError(function (arg0, arg1) {
        arg0.randomFillSync(arg1);
    }, arguments) };
    imports.wbg.__wbg_require_b74f47fc2d022fd6 = function() { return handleError(function () {
        const ret = module.require;
        return ret;
    }, arguments) };
    imports.wbg.__wbg_set_453345bcda80b89a = function() { return handleError(function (arg0, arg1, arg2) {
        const ret = Reflect.set(arg0, arg1, arg2);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_set_b7f1cf4fae26fe2a = function(arg0, arg1, arg2) {
        const ret = arg0.set(arg1, arg2);
        return ret;
    };
    imports.wbg.__wbg_setname_832b43d4602cb930 = function(arg0, arg1, arg2) {
        arg0.name = getStringFromWasm0(arg1, arg2);
    };
    imports.wbg.__wbg_size_af8602b0b838d49e = function(arg0) {
        const ret = arg0.size;
        return ret;
    };
    imports.wbg.__wbg_static_accessor_GLOBAL_8921f820c2ce3f12 = function() {
        const ret = typeof global === 'undefined' ? null : global;
        return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
    };
    imports.wbg.__wbg_static_accessor_GLOBAL_THIS_f0a4409105898184 = function() {
        const ret = typeof globalThis === 'undefined' ? null : globalThis;
        return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
    };
    imports.wbg.__wbg_static_accessor_SELF_995b214ae681ff99 = function() {
        const ret = typeof self === 'undefined' ? null : self;
        return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
    };
    imports.wbg.__wbg_static_accessor_WINDOW_cde3890479c675ea = function() {
        const ret = typeof window === 'undefined' ? null : window;
        return isLikeNone(ret) ? 0 : addToExternrefTable0(ret);
    };
    imports.wbg.__wbg_subarray_70fd07feefe14294 = function(arg0, arg1, arg2) {
        const ret = arg0.subarray(arg1 >>> 0, arg2 >>> 0);
        return ret;
    };
    imports.wbg.__wbg_toString_7268338f40012a03 = function() { return handleError(function (arg0, arg1) {
        const ret = arg0.toString(arg1);
        return ret;
    }, arguments) };
    imports.wbg.__wbg_versions_4e31226f5e8dc909 = function(arg0) {
        const ret = arg0.versions;
        return ret;
    };
    imports.wbg.__wbg_wbindgenbooleanget_3fe6f642c7d97746 = function(arg0) {
        const v = arg0;
        const ret = typeof(v) === 'boolean' ? v : undefined;
        return isLikeNone(ret) ? 0xFFFFFF : ret ? 1 : 0;
    };
    imports.wbg.__wbg_wbindgenisbigint_ecb90cc08a5a9154 = function(arg0) {
        const ret = typeof(arg0) === 'bigint';
        return ret;
    };
    imports.wbg.__wbg_wbindgenisfunction_8cee7dce3725ae74 = function(arg0) {
        const ret = typeof(arg0) === 'function';
        return ret;
    };
    imports.wbg.__wbg_wbindgenisnull_f3037694abe4d97a = function(arg0) {
        const ret = arg0 === null;
        return ret;
    };
    imports.wbg.__wbg_wbindgenisobject_307a53c6bd97fbf8 = function(arg0) {
        const val = arg0;
        const ret = typeof(val) === 'object' && val !== null;
        return ret;
    };
    imports.wbg.__wbg_wbindgenisstring_d4fa939789f003b0 = function(arg0) {
        const ret = typeof(arg0) === 'string';
        return ret;
    };
    imports.wbg.__wbg_wbindgenisundefined_c4b71d073b92f3c5 = function(arg0) {
        const ret = arg0 === undefined;
        return ret;
    };
    imports.wbg.__wbg_wbindgennumberget_f74b4c7525ac05cb = function(arg0, arg1) {
        const obj = arg1;
        const ret = typeof(obj) === 'number' ? obj : undefined;
        getDataViewMemory0().setFloat64(arg0 + 8 * 1, isLikeNone(ret) ? 0 : ret, true);
        getDataViewMemory0().setInt32(arg0 + 4 * 0, !isLikeNone(ret), true);
    };
    imports.wbg.__wbg_wbindgenstringget_0f16a6ddddef376f = function(arg0, arg1) {
        const obj = arg1;
        const ret = typeof(obj) === 'string' ? obj : undefined;
        var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        var len1 = WASM_VECTOR_LEN;
        getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
        getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    };
    imports.wbg.__wbg_wbindgenthrow_451ec1a8469d7eb6 = function(arg0, arg1) {
        throw new Error(getStringFromWasm0(arg0, arg1));
    };
    imports.wbg.__wbindgen_cast_2241b6af4c4b2941 = function(arg0, arg1) {
        // Cast intrinsic for `Ref(String) -> Externref`.
        const ret = getStringFromWasm0(arg0, arg1);
        return ret;
    };
    imports.wbg.__wbindgen_cast_cb9088102bce6b30 = function(arg0, arg1) {
        // Cast intrinsic for `Ref(Slice(U8)) -> NamedExternref("Uint8Array")`.
        const ret = getArrayU8FromWasm0(arg0, arg1);
        return ret;
    };
    imports.wbg.__wbindgen_cast_d6cd19b81560fd6e = function(arg0) {
        // Cast intrinsic for `F64 -> Externref`.
        const ret = arg0;
        return ret;
    };
    imports.wbg.__wbindgen_init_externref_table = function() {
        const table = wasm.__wbindgen_export_2;
        const offset = table.grow(4);
        table.set(0, undefined);
        table.set(offset + 0, undefined);
        table.set(offset + 1, null);
        table.set(offset + 2, true);
        table.set(offset + 3, false);
        ;
    };

    return imports;
}

function __wbg_init_memory(imports, memory) {

}

function __wbg_finalize_init(instance, module) {
    wasm = instance.exports;
    __wbg_init.__wbindgen_wasm_module = module;
    cachedDataViewMemory0 = null;
    cachedUint16ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;


    wasm.__wbindgen_start();
    return wasm;
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (typeof module !== 'undefined') {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();

    __wbg_init_memory(imports);

    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }

    const instance = new WebAssembly.Instance(module, imports);

    return __wbg_finalize_init(instance, module);
}

async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;


    if (typeof module_or_path !== 'undefined') {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (typeof module_or_path === 'undefined') {
        module_or_path = new URL('bittensor_core_wasm_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    __wbg_init_memory(imports);

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync };
export default __wbg_init;
