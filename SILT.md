# Silt Wallet v2: technical notes

For people and agents working on the wallet. The README covers what it does and how to build it.

## Scope of Silt Wallet v1 (frozen Dec 10, plan task D1)

"Silt Wallet v1" in the launch plan is this wallet's first release for Silt v2 (ready Dec 13, live at block 400,001).

**In:**
- Networks: Silt v2 mainnet and the Silt v2 testnet, plus any node the user enters (dev). Nothing else.
- Accounts: create a v2 account (24 words), import words, import a Silt v1 (3.x or siltcli) account, export a backup, watch-only addresses. A v1 account keeps the same address on v2.
  - The phrase import screen warns: “If you've used this phrase on any other chain (Bittensor, Polkadot, an exchange), create a new one for Silt instead.”
- SILT and alpha: balances (free and staked alpha per subnet), send, receive, fee in SILT, address book.
- Staking (NPoS): bond, nominate validators, instant unstake, rewards per era, validator details (commission, self-stake, total backing).
- Auto-buy settings: hidden behind a flag until the chain ships `AutoBuy` (plan task A7).
- Alpha: stake and unstake to a subnet validator; subnets held with ticker and netuid.
- Order book: buy, sell, cancel.
- Plain-word preview of every call before signing. Calls the wallet can't decode are not signed.
- dApp connection for siltapp: see `WALLET-DAPP-API.md`.
- Chrome and Firefox builds.

**Out:**
- Other chains, EVM, NFTs, swaps, price feeds, hardware wallets and analytics (removed from the Talisman base).
- Consensus seats. Silt v2 has no seats for users, so the seat-bonding screen is gone.
- Running a validator from the wallet (session keys, `validate`). Validators use siltcli and their node.
- The generic polkadot.js `signPayload`/`signRaw` for dApps (see `WALLET-DAPP-API.md`).
- Paying fees in alpha. Fees are SILT only.

## Accounts and keys

| Kind | Curve in the keyring | Secret stored | Address |
| --- | --- | --- | --- |
| Silt v2 | `silt-mldsa65` | 32-byte BIP-39 entropy of the 24 words | bittensor-core `Keypair.fromMnemonic(words, CryptoType.MlDsa65Fixed).ss58Address` |
| Legacy (3.x / siltcli v1) | `silt-legacy-mldsa65` | the 32-byte ML-DSA-65 seed (the 24 words encode it directly) | SHA-384(`"silt-ml-dsa-65-account-v9\0"` ‖ public key)[0..32], SS58 prefix 42 |
| Watch-only | (none) | nothing | any SS58 address |

- No sr25519, ed25519 or ecdsa accounts. Silt v2 refuses those signers from genesis, so the wallet can't create, import or sign with them: the keyring accepts only the two curves above, and a 3.x backup holding an sr25519 key is refused. Rotating ML-DSA-65 and Falcon accounts, which the chain also accepts, are planned for 4.1.

- v2 accounts use HashedAccounts profile 5 (registration-free, fixed key, generation 0). Profile 4 (rotating) would need an on-chain registration and a sponsor's deposit before first use. The chain must have `AdminUtils.HashedAccountsEnabled = true`.
- Signing: the background signs `call ++ extra ++ additional` (never blake2-shortened). A v2 signature is the 5,367-byte authorization envelope; the extrinsic uses `signature_version` 8 and is about 5.5 KB.
- Legacy accounts sign with ML-DSA profile 11 (silt-subtensor `silt/V2-MIGRATION.md` section 6):
  - The signer address is a 2,058-byte header followed by a 3,309-byte ML-DSA-65 signature: 5,367 bytes in all. The header is account ‖ version 2 ‖ algorithm 11 ‖ generation (u64 LE, 0) ‖ public key ‖ SHAKE256-64(`"silt/ms/v2/key"` ‖ `02 04` ‖ public key).
  - The signature covers `"silt/ms/v2/transaction"` ‖ header ‖ `call ++ extra ++ additional`, under the FIPS 204 context `silt-v2/legacy-mldsa65/v1`.
  - The extrinsic is v4 signed, with `MultiAddress::Raw(signer address)` and an Ed25519 carrier signature of 64 bytes of `0x4d`, followed by the extensions and the call (`assembleLegacyTx` in `src/ui/silt/chain/tx.ts`).
  - The wallet enables signing only when `AdminUtils.HashedAccountsEnabled` is true and the account has a genesis legacy record (`HashedAccounts.MlDsaAccounts` starting `02 0b`); see `legacySigning` in `src/ui/silt/chain/reads.ts`.
  - The format matches siltcli v2 (`sdk/python/silt/legacy.py`). The vector test pins both.
- 3.x backup files: `{type:"silt-wallet", version:1, kdf: PBKDF2-SHA256 600,000, cipher: AES-256-GCM}`, AAD `["silt-wallet",1,"ML-DSA-65",account,address]`, backup password of at least 12 characters. Import and export are both supported.

## Chain reads and calls

| What | How |
| --- | --- |
| SILT | `System.Account` |
| Free alpha | `SubtensorModule.FreeAlpha(coldkey, netuid)` |
| Staked alpha | `StakeInfoRuntimeApi.get_stake_info_for_coldkey` |
| Subnets | `SubtensorModule.NetworksAdded`, `TokenSymbol`, `SubnetIdentitiesV3` |
| Validators to stake to | `SubtensorModule.TotalHotkeyAlpha(hotkey, netuid)` |
| Book, last price, my offers | `OrderBookRuntimeApi.book / last_price / offers_of`; constants `OfferDeposit`, `MinOfferAmount` |
| Staking | `Staking.Bonded`, `Ledger`, `Payee`, `Nominators`, `Validators`, `ActiveEra`, `ErasStakersOverview/Paged`, `ErasRewardPoints`, `ErasValidatorReward`, `ErasValidatorPrefs`, `ClaimedRewards`, Silt's `UnbondedInEra` and `ValidatorUnbondFrom`; `Session.Validators` |
| Auto-buy | `AutoBuy.Plans`; constants `BuyWindow`, `MaxPremium`. The screen hides when the runtime has no `AutoBuy` |
| Subnet burn | `SubnetRegistrationRuntimeApi.get_network_registration_cost` |
| Calls | `Balances.transfer_keep_alive`, `SubtensorModule.transfer_alpha / stake_alpha / unstake_alpha`, `OrderBook.place_offer / cancel_offer`, `Staking.bond / bond_extra / nominate / unbond / withdraw_unbonded / chill / set_payee / payout_stakers(_by_page)`, `AutoBuy.set_plan` |

Prices are exact fractions `n/d` (u32 each), SILT per alpha; both tokens have 9 decimals. A buy without a validator goes to the account's auto-stake hotkey, otherwise it stays free. An unfilled remainder rests on the book with a refundable deposit.

## Fees

The review shows `query_call_info` for the call at signed size plus `MLDSA_VERIFY_FEE_ALLOWANCE` (300,000 grains) for the ML-DSA check, which the bare call info omits. The node can't price a signed ML-DSA extrinsic with `query_info` on spec 500 (it traps). The quote is an upper bound: the chain refunds unused weight, and the result screen shows the actual fee from `TransactionPayment.TransactionFeePaid`.

## Network settings

Settings → Network holds the node (`wss://`, or `ws://` only for this computer), an optional pinned genesis hash, the history API and the explorer. The mainnet v2 node and genesis are left empty until the signed v2 genesis is published; fill `PRESETS` in `src/ui/silt/settings.ts` in that release.

## bittensor-core

`src/vendor/bittensor-core` holds the wasm-bindgen glue and type definitions; the `.wasm` is in `public/`. It is built from `silt-subtensor-cli/sdk/bittensor-core-wasm` with one patched file (`keys.rs`, included with its diff); `BUILD.md` and `CHANGES.md` there give the exact steps and the SHA-256 of the output.

## Rehearsal

`rehearsal/` runs the built extension against a private dev node. See its README.

## Previews (D7)

`ReviewPanel` composes the call, decodes those bytes with `Runtime.decodeCall`, and shows `describeCall` (`src/ui/silt/chain/describe.ts`). The caller's own summary is never shown as the description. Unknown calls are listed raw and the Sign button stays off. `describe.test.ts` composes every call with the Silt v2 runtime metadata (`chain/fixtures/npos-metadata.scale.gz`, spec 500 from a `silt-npos-single` dev chain) and pins the wording.

## dApp connection (D8)

See `WALLET-DAPP-API.md`. Page world script → isolated bridge → background (`src/core/domains/dapp/service.ts`) → a wallet window (`screens/Dapp.tsx`). The origin always comes from `port.sender`. Connected sites are in `chrome.storage.local` under `siltSites`.
