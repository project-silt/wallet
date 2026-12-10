# CHANGES: bittensor-core-wasm (scratch copy only)

## Dec 10, 2026: rebuild from `silt/npos` (silt_ prefix and silt/ domains)

The Dec 8 build below came from `silt-subtensor-cli`, with Bittensor's strings
(`bittensor/ms/v2/tx`, `tao_`). From `silt/npos` c6d320ec6, the chain uses `silt/…` domains
and the `silt_` receiving prefix, and it refuses the old ones, so the wasm must be rebuilt from
`silt/npos`. `keys.rs` here applies to `silt/npos`'s `sdk/bittensor-core-wasm/src/keys.rs`
(`keys.rs.diff` is against that file). It has the Dec 8 changes plus:

- `CryptoType` gains `Falcon512 = 9`, `Falcon512Hashed = 10`, `Falcon1024 = 11` and
  `Falcon1024Hashed = 12` (the core's `CRYPTO_FALCON*` codes).
- A free function `decodeReceivingAddress(address)` returns the descriptor of a `silt_` address.
  `Keypair.fromHashedDescriptor` then gives its SS58 account.

The domain strings themselves come from the core crate, not from this file.


All changes are in one file, `sdk/bittensor-core-wasm/src/keys.rs`. Nothing changed in
`bittensor-core`, and nothing changed in the original tree
(`/Users/leehall/Documents/ChatGPT/silt-subtensor-cli`). The patched file is in
`src-patch/keys.rs`, and the diff is in `src-patch/keys.rs.diff`, shown below.

What changed, in short:

1. `CryptoType` gains `MlDsa65 = 7` (`keys::CRYPTO_MLDSA65`, the rotating or registered
   HashedAccounts profile 4) and `MlDsa65Fixed = 8` (`keys::CRYPTO_MLDSA65_FIXED`, the
   registration-free profile 5). The numeric codes are the same as the core constants.
2. `hashedDescriptor`, `hashedCurrentCommitment` and `signHashed` now forward to the
   profile-agnostic core functions `authorization_descriptor`,
   `authorization_current_commitment` and `sign_authorization`. Before this change they
   called the classical-only `hashed_*` functions, which throw
   "operation requires a hashed key descriptor" for ML-DSA. The Python binding
   (`bittensor-core-py/src/keys.rs`) already works this way. For classical hashed keys,
   `authorization_*` forwards to the same `hashed_*` functions, so their behaviour does not
   change; the crate's `tests/smoke.mjs` still passes.
3. New thin bindings:
   - getters `hashedGeneration` (bigint), `hashedSigningPublicKey` (1952 bytes for
     ML-DSA-65) and `hashedNextCommitment`;
   - methods `hashedCommitment(generation: bigint)` and `signMldsa(payload)`;
   - free functions `verifyMldsaAuthorization(proof, payload, descriptor, generation, commitment64)`
     and `decodeHashedReceivingAddress(address)`.

These already worked for ML-DSA without changes: `fromMnemonic` (requires 24 words),
`fromSeed`, `fromPrivateKey`, `atGeneration`, `fromHashedDescriptor`,
`hashedReceivingAddress`, `ss58Address`, `publicKey`, `cryptoType`, `signingScheme` and
`accountType`.

```diff
--- /Users/leehall/.claude/jobs/2f616ca1/tmp/corewasm/keys.rs.orig	2026-12-08 19:02:03
+++ keys.rs	2026-12-08 19:02:22
@@ -16,6 +16,10 @@
     Sr25519 = 1,
     Hashed = 4,
     HashedEd25519 = 6,
+    /// Rotating (registered) ML-DSA-65 account: HashedAccounts profile 4.
+    MlDsa65 = 7,
+    /// Registration-free fixed ML-DSA-65 account: profile 5.
+    MlDsa65Fixed = 8,
 }
 
 fn crypto_code(crypto_type: Option<CryptoType>) -> u8 {
@@ -24,6 +28,8 @@
         CryptoType::Sr25519 => keys::CRYPTO_SR25519,
         CryptoType::Hashed => keys::CRYPTO_HASHED,
         CryptoType::HashedEd25519 => keys::CRYPTO_HASHED_ED25519,
+        CryptoType::MlDsa65 => keys::CRYPTO_MLDSA65,
+        CryptoType::MlDsa65Fixed => keys::CRYPTO_MLDSA65_FIXED,
     }
 }
 
@@ -162,14 +168,46 @@
 
     #[wasm_bindgen(getter, js_name = hashedDescriptor)]
     pub fn hashed_descriptor(&self) -> Result<Vec<u8>, JsValue> {
-        self.inner.hashed_descriptor().map_err(to_js_err)
+        self.inner.authorization_descriptor().map_err(to_js_err)
+    }
+
+    /// Signing generation this view is pinned to (see `atGeneration`).
+    #[wasm_bindgen(getter, js_name = hashedGeneration)]
+    pub fn hashed_generation(&self) -> Result<u64, JsValue> {
+        self.inner.authorization_generation().map_err(to_js_err)
+    }
+
+    /// Current-generation signing public key (1952 bytes for ML-DSA-65).
+    #[wasm_bindgen(getter, js_name = hashedSigningPublicKey)]
+    pub fn hashed_signing_public_key(&self) -> Result<Vec<u8>, JsValue> {
+        self.inner.authorization_public_key().map_err(to_js_err)
+    }
+
+    #[wasm_bindgen(getter, js_name = hashedNextCommitment)]
+    pub fn hashed_next_commitment(&self) -> Result<Vec<u8>, JsValue> {
+        self.inner
+            .authorization_next_commitment()
+            .map_err(to_js_err)
+    }
+
+    #[wasm_bindgen(js_name = hashedCommitment)]
+    pub fn hashed_commitment(&self, generation: u64) -> Result<Vec<u8>, JsValue> {
+        self.inner
+            .authorization_commitment(generation)
+            .map_err(to_js_err)
+    }
+
+    /// Sign a complete, unshortened ML-DSA payload; returns the canonical
+    /// MlDsaSignerAddress envelope.
+    #[wasm_bindgen(js_name = signMldsa)]
+    pub fn sign_mldsa(&self, payload: &[u8]) -> Result<Vec<u8>, JsValue> {
+        self.inner.sign_mldsa(payload).map_err(to_js_err)
     }
 
     #[wasm_bindgen(getter, js_name = hashedCurrentCommitment)]
     pub fn hashed_current_commitment(&self) -> Result<Vec<u8>, JsValue> {
         self.inner
-            .hashed_current_commitment()
-            .map(|value| value.to_vec())
+            .authorization_current_commitment()
             .map_err(to_js_err)
     }
 
@@ -181,7 +219,9 @@
     /// Sign a fully composed standard v4 payload for a rotating account.
     #[wasm_bindgen(js_name = signHashed)]
     pub fn sign_hashed(&self, implication: &[u8]) -> Result<Vec<u8>, JsValue> {
-        self.inner.sign_hashed(implication).map_err(to_js_err)
+        self.inner
+            .sign_authorization(implication)
+            .map_err(to_js_err)
     }
 
     /// Generate a fresh mnemonic with `nWords` (12/15/18/21/24; default 12).
@@ -254,3 +294,25 @@
         ss58_format.unwrap_or(DEFAULT_SS58_FORMAT),
     ))
 }
+
+/// Verify an ML-DSA/Falcon authorization envelope against independently
+/// resolved authority (descriptor, generation and 64-byte commitment).
+#[wasm_bindgen(js_name = verifyMldsaAuthorization)]
+pub fn verify_mldsa_authorization(
+    proof: &[u8],
+    payload: &[u8],
+    descriptor: &[u8],
+    generation: u64,
+    expected_commitment: &[u8],
+) -> Result<bool, JsValue> {
+    let commitment = <[u8; 64]>::try_from(expected_commitment)
+        .map_err(|_| value_err("post-quantum commitment must be 64 bytes"))?;
+    keys::verify_mldsa_authorization(proof, payload, descriptor, generation, &commitment)
+        .map_err(to_js_err)
+}
+
+/// Decode a hashed/ML-DSA receiving address back to its public descriptor.
+#[wasm_bindgen(js_name = decodeHashedReceivingAddress)]
+pub fn decode_hashed_receiving_address(address: &str) -> Result<Vec<u8>, JsValue> {
+    keys::decode_hashed_receiving_address(address).map_err(to_js_err)
+}
```
