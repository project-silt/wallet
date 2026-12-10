# BUILD: bittensor-core-wasm with ML-DSA-65 (web + nodejs)

## Current build (Dec 10, 2026): silt/npos 920cbecbf

Built by W1 from `silt/npos` commit `920cbecbf`, which is `8c1bc8935` plus this folder's
`keys.rs` (wallet commit `e0315c9`). The recipe is the one below, with the source taken from
`silt/npos` instead of `silt-subtensor-cli`: `--locked`, rustc 1.89.0, wasm-bindgen 0.2.104,
no wasm-opt. Neither `.wasm` contains `bittensor/` or `tao_`.

| file | sha256 |
|---|---|
| `bittensor_core_wasm.js` (web) | `d5b10d328c37d1f5df576ac05755836a44122a8b13686b4ac05aa4d68a379d6b` |
| `bittensor_core_wasm.d.ts` (web) | `a88ede2ab4fcfe35dda106a8ffcfe48b8db82a710f696292f053c091b199dfbf` |
| `public/bittensor_core_wasm_bg.wasm` (web) | `28827747577a35c77b9d5486ba7642276338fc00bdebc058a66409780b38b5c8` |
| node build `bittensor_core_wasm_bg.wasm` (not vendored) | `5e44f18d2c417cca7eb3c562ae36a3546cbfbb1dcac4bf629d2929f5b7ab31a0` |

W1's checks are in `sdk/bittensor-core-wasm/tests/silt_checks.mjs`. They cover smoke.mjs, a
fixed ML-DSA-65 envelope, rotating generation 1, `decodeReceivingAddress` (accepts `silt_`;
refuses `tao_`/`bth1_`/`bth2_`/`SILT_`, whitespace and a bad checksum), Falcon 9–12, and loading
the web build. The wallet's own checks: `test:silt`, plus `rehearsal/staking.ts` (15/15),
`legacy-live.ts` (5/5) and `dapp.ts` (17/17) on a `silt-npos-single` chain built from `c2beebd9d`.

The Dec 8 build described below is history.


## Versions
- Source: a copy of `/Users/leehall/Documents/ChatGPT/silt-subtensor-cli`, made 2026-12-08 from its working tree (including uncommitted changes) without `target/`, `.venv`, `node_modules`, `.git` or `__pycache__`. It is at `/Users/leehall/.claude/jobs/2f616ca1/tmp/corewasm/src`, with the `keys.rs` patch from CHANGES.md applied.
- Docker image: `silt-subtensor-toolchain:1.89`. rustc 1.89.0 (29483883e 2025-08-04), cargo 1.89.0, target `wasm32-unknown-unknown`.
- `wasm-bindgen` crate 0.2.104 (from Cargo.lock) and `wasm-bindgen-cli` 0.2.104, installed with `--locked`.
- No wasm-opt or wasm-pack. The `.wasm` files are the raw cargo release build passed through wasm-bindgen.

## Outputs and sha256
| file | bytes | sha256 |
|---|---|---|
| cargo output `bittensor_core_wasm.wasm` | 2,501,756 | `d82d701ec87f1a6c690103a216ccbfde5552ae5390a7775b7a645933f2df8c44` |
| `web/bittensor_core_wasm_bg.wasm` | 2,119,727 (about 717 KiB gzip -9) | `ed29a722d084c35327a50d583dc27d4272e3e36af4ff1d9d09b504d6d763f493` |
| `node/bittensor_core_wasm_bg.wasm` | 2,120,882 | `a0438cc34c35f9dd8419ddc5a02c572d97cb826dcd2a2e2e4eb13ae86315e7cf` |

## Commands
`scripts/dc.sh` wraps `docker run`. It uses only private named volumes: `corewasm-cargo` for the registry, `corewasm-git`, `corewasm-target` and `corewasm-bin` for the wasm-bindgen CLI.

```bash
ROOT=/Users/leehall/.claude/jobs/2f616ca1/tmp/corewasm
# 1. Copy the source (read-only on the original)
rsync -a --exclude target --exclude .venv --exclude node_modules --exclude .git --exclude __pycache__ \
  /Users/leehall/Documents/ChatGPT/silt-subtensor-cli/ $ROOT/src/
cp $ROOT/out/src-patch/keys.rs $ROOT/src/sdk/bittensor-core-wasm/src/keys.rs

# 2. Optional: seed the private cargo caches from the existing fork caches (source volumes mounted :ro)
docker run --rm -v silt-subtensor-cargo:/from-reg:ro -v silt-subtensor-git:/from-git:ro \
  -v corewasm-cargo:/to-reg -v corewasm-git:/to-git alpine \
  sh -c 'cp -a /from-reg/. /to-reg/ && cp -a /from-git/. /to-git/'

# 3. The wrapper (contents of scripts/dc.sh)
docker run --rm -m 5500m \
  -v "$ROOT/src:/src" -v "$ROOT/out:/out" \
  -v corewasm-cargo:/usr/local/cargo/registry -v corewasm-git:/usr/local/cargo/git \
  -v corewasm-target:/target -v corewasm-bin:/opt/wbg \
  -e CARGO_TARGET_DIR=/target -e CARGO_BUILD_JOBS=2 \
  -e RUSTUP_TOOLCHAIN=1.89.0-aarch64-unknown-linux-gnu \
  -w /src silt-subtensor-toolchain:1.89 bash -c "<cmd>"

# 4. Install the wasm-bindgen CLI (once; it is kept in the corewasm-bin volume)
scripts/dc.sh 'cargo install wasm-bindgen-cli --version 0.2.104 --locked --root /opt/wbg'

# 5. Build (about 50 s warm)
scripts/dc.sh 'cargo build -p bittensor-core-wasm --release --target wasm32-unknown-unknown --locked'

# 6. Generate the bindings
scripts/dc.sh 'W=/target/wasm32-unknown-unknown/release/bittensor_core_wasm.wasm;
  /opt/wbg/bin/wasm-bindgen --target web    --out-dir /out/web  $W &&
  /opt/wbg/bin/wasm-bindgen --target nodejs --out-dir /out/node $W'
```

Why `RUSTUP_TOOLCHAIN` is set: the repo's `rust-toolchain.toml` asks for channel `1.89` with extra components. Without the override, rustup downloads a fresh `1.89` toolchain into the container on every run, and that toolchain has no `wasm32-unknown-unknown` std. The override uses the image's preinstalled `1.89.0` toolchain, which is the same rustc.

## Tests run (host Node v26.5.0)
- `node scripts/mldsa-test.mjs out/node`: keys, sign/verify, rotation, the fixed profile, and a read-only runtime round trip against ws://127.0.0.1:19944 (spec 500). Prints `ALL OK`.
- `node sdk/bittensor-core-wasm/tests/smoke.mjs`, with `out/node` copied to `pkg-node/` in the scratch copy: `smoke: all assertions passed`.
- The web ESM build was loaded in Node through `default({module_or_path: bytes})`; it derived a key and signed.
- `scripts/validate-only.mjs` asks the node to validate the extrinsic with `state_call TaggedTransactionQueue_validate_transaction`. This is a dry run and submits nothing. It returns `Invalid::BadProof` for ML-DSA because `AdminUtils.HashedAccountsEnabled` is unset on that dev node, and the runtime (`runtime/src/hashed_extrinsic.rs`) rejects every ML-DSA extrinsic before checking the signature when that flag is off. The control check (`scripts/validate-alice.mjs`, Alice sr25519 through the same harness) returns `Ok`.
