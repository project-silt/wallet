# Silt Wallet ↔ dApp connection API (v1)

Status: **agreed between W3 (wallet) and W4 (siltapp), Dec 10.** This file is the source of truth.
siltapp's `design/WALLET-DAPP-API.md` follows it. Change it only by agreement, and bump `version`.

Plan task: D8 (wallet), E2 (siltapp).

## Why the wallet builds the transaction

Silt v2 signatures are 5,367-byte ML-DSA-65 envelopes (`signature_version` 8, or the legacy
profile-11 format for migrated v1 accounts). A dApp that built its own extrinsic would need the
wallet's post-quantum codec and the runtime metadata. siltapp is a static site with no build
step. So the **wallet builds, decodes, previews, signs and submits** the call. The dApp only says
which call with which arguments, then follows the status.

The user always reviews the wallet's own decoding of the exact call bytes it signs (D7), never
the dApp's description. There is no blind signing.

## 1. Discovery

```js
window.injectedWeb3["silt-wallet"] = { version: "1.0.0", enable(originName) → Promise<Injected> }
```

- The key is `silt-wallet`, not `talisman`, so a page can tell Silt Wallet from other extensions.
- The wallet injects at `document_start`. A page should still wait up to about 1 s before saying
  "not installed".

## 2. enable(originName)

- The first call from an origin opens the wallet's connect prompt. It shows the origin and the
  name the page gave. The user picks which accounts to share.
- Rejected → throws `{code: "Rejected"}`.
- Origin not on the allow-list → throws `{code: "Unauthorized"}` without a prompt.
- Allow-list:
  - `https://siltapp.io`
  - `https://testnet.siltapp.io`
  - Silt Console (`https://console.siltapp.io`, `https://console.testnet.siltapp.io`): being built
    for 4.5.1. These are optional sites in the manifest, never granted at install or update, so an
    update never turns the wallet off for everyone else. Until the person allows a Console site,
    the wallet has no script there and `injectedWeb3["silt-wallet"]` is missing. To allow it, the
    person opens Silt Wallet from the toolbar on that Console page and presses **Allow Silt
    Console**; Chrome asks them to confirm, for that one site only. The wallet then registers its
    two scripts for that site and reloads the tab. Allowing connects no account: the page still
    calls `enable`, which opens the connect prompt as on siltapp.io. Removing the access (Chrome's
    settings, or Disconnect in the wallet's Connected sites) removes the scripts and the site's
    connection, and open requests end as `Dropped`. Console's pages should say "Open Silt Wallet
    from the toolbar and press Allow Silt Console" when the wallet object is missing. The two are
    separate origins, so a site's connection and the accounts it may see are never shared between
    the portal and Console.
  - `http://127.0.0.1:<any port>` and `http://localhost:<any port>`, only in a developer build
    made with `WXT_SILT_LOCAL_SITES=1`. Store builds refuse them.
- Connecting from the wallet (4.5.0): the popup's site bar shows the open site,
  connected or "Not connected". For a site on the allow-list, the person can pick accounts there
  before the site asks. The site then finds itself connected: `enable` returns at once with no
  prompt. Other sites are told they can't connect, and nothing is stored.
- Revoking a site in the wallet's **Connected sites** page makes every later call throw
  `Unauthorized`. It also fires `accounts.subscribe` with `[]`.
- Locked wallet: `enable` and `submit` open the wallet's unlock prompt. The page never sees the
  password. If the user closes it, they throw `{code: "Locked"}`.

Returns `Injected`:

```ts
{
  accounts: {
    get(): Promise<Account[]>,
    subscribe(cb: (accounts: Account[]) => void): () => void,   // returns unsubscribe
  },
  silt: SiltApi,
}
Account = { address: string /* SS58, prefix 42 */, name?: string, kind: "v2" | "legacy" }
```

Watch-only accounts are never shared.

**Not in v1:** the polkadot.js `signer` (`signPayload`, `signRaw`). A polkadot.js signature can't
carry a 5,367-byte ML-DSA envelope or signature version 8, so a generic dApp couldn't use it
anyway. `injected.signer` is `undefined` in v1. It may come later, returning `signedTransaction`.

## 3. The Silt API (`injected.silt`)

```ts
silt.network(): Promise<{ genesisHash: "0x…", name: string, endpoint: string, specVersion: number }>
silt.subscribeNetwork(cb): () => void

// From 4.5.0. Only after enable(); before that it throws {code: "Unauthorized"}.
silt.capabilities(): Promise<{
  network: { genesisHash: "0x…", name: string },
  specVersion: number,
  advanced: boolean,               // developer calls: true only on the Silt testnet, with the
                                   // person's Subnet developer mode and this site's switch on
  calls: string[],                 // "Pallet.method": exactly the calls the wallet signs for a site
}>

silt.submit(request: {
  address: string,                 // one of the shared accounts
  genesisHash: "0x…",              // the chain the page is showing; the wallet refuses if different
  call: { pallet: string, method: string, args: object },
  memo?: string,                   // short line the page suggests; the wallet shows its OWN
                                   // decoding first and the memo below it, marked "from <origin>"
  advanced?: true,                 // a developer call (4.5.0, testnet only): any call the
                                   // wallet's own metadata allows for developers, not only the
                                   // table below; refused with AdvancedNotAllowed unless
                                   // capabilities().advanced is true
}, onStatus?: (s: TxStatus) => void): Promise<TxStatus /* the last one */>

TxStatus = {
  id: string,                       // the wallet's request id
  status: "awaiting-approval" | "rejected" | "submitted" | "in-block" | "final"
        | "failed" | "dropped",
  txHash?: "0x…", blockHash?: "0x…", blockNumber?: number,
  fee?: string,                     // actual fee in grains of SILT, from TransactionFeePaid
  events?: { pallet: string, name: string, data: object }[],   // this extrinsic's events only
  error?: { code: ErrorCode, message: string },  // set for rejected, failed and dropped
}
```

- The promise resolves on `final`, `failed`, `rejected` or `dropped`. It never rejects once a
  request id exists. `onStatus` sees every step.
- `submitted` with a `txHash` means it was sent. If the wallet can't tell the result yet, for
  example because its window was closed or a node doesn't answer, that (or `in-block`) stays the
  last status and the promise stays open. Look the hash up on the chain. Never ask for the same
  transaction again: only `rejected`, `failed` and `dropped` mean it didn't happen.
- A call that fails in its block is `failed` with `ChainError` once that block is final. Until
  then the status stays `submitted`, with the block: another block can still take its place, and
  the same call can succeed there.
- `dropped` means that every block it could have been in is final and none holds it.
- `events` lets the page show fills before its indexer catches up (`OrderBook.Trade`,
  `OrderBook.OfferPlaced`, `Staking.Bonded`, and so on). Values are JSON: big numbers are
  decimal strings, accounts are SS58.
- Fees are SILT only. If the account's free SILT can't pay the quoted fee, the wallet shows the
  warning and disables Approve. If the user closes the prompt then, the result is `failed` with
  `InsufficientFee`.
- One prompt at a time per origin. A second `submit` while one is awaiting approval waits in a
  queue. The wallet shows "2 requests" in the prompt.

### Units and shapes

- Amounts are **decimal strings in grains**: 1 SILT = 1 alpha = 10⁹ grains. This is the same unit
  siltapp calls rao.
- Prices are exact fractions `{n, d}` (u32 each), SILT per alpha, as `Price` in
  `pallet-silt-orderbook`. Both tokens have 9 decimals, so the grain ratio is the token ratio.
- Accounts are SS58 strings.
- Percents are integers from 0 to 100.
- Unit enum variants are strings (`"Buy"`, `"Rest"`, `"Staked"`). A variant with data is a
  one-key object (`{"Account": "5…"}`).

### Calls a page may send (v1)

| pallet.method | args | notes |
|---|---|---|
| `OrderBook.place_offer` | `{netuid, side: "Buy"\|"Sell", amount, price: {n,d}, stake_to: ss58\|null, from_hotkey: ss58\|null, on_limit: "Rest"\|"Cancel"}` | `on_limit: "Cancel"` at a guard price is fill-or-cancel |
| `OrderBook.update_offer` | `{offer_id, new_amount, new_price: {n,d}}` | `new_amount` `"0"` cancels |
| `OrderBook.cancel_offer` | `{offer_id}` | |
| `Staking.bond` | `{value, payee}` | `payee`: `"Staked"`, `"Stash"`, `"None"` or `{"Account": ss58}` |
| `Staking.bond_extra` | `{max_additional}` | |
| `Staking.nominate` | `{targets: ss58[]}` | 1 to 16 targets |
| `Staking.unbond` | `{value}` | instant for nominators; see below |
| `Staking.withdraw_unbonded` | `{num_slashing_spans}` | only needed by validators (28-era delay) |
| `Staking.chill` | `{}` | stop nominating; the bond stays |
| `Staking.set_payee` | `{payee}` | |
| `Staking.payout_stakers` | `{validator_stash, era}` | anyone may call it |
| `SubtensorModule.stake_alpha` | `{hotkey, netuid, amount}` | |
| `SubtensorModule.unstake_alpha` | `{hotkey, netuid, amount}` | |
| `SubtensorModule.register_network` | `{hotkey}` | the wallet shows the current burn |
| `SubtensorModule.set_reject_staking_hotkey_growth` | `{enabled: true\|false}` | being built in 4.5.0 |
| `SubtensorModule.set_reject_locked_alpha` | `{enabled: true\|false}` | being built in 4.5.0; `true` is Silt's default |
| `SubtensorModule.clear_coldkey_swap_announcement` | `{}` | being built in 4.5.0 |
| `SubtensorModule.release_own_coldkey_swap_destination_reservation` | `{}` | being built in 4.5.0 |
| `SubtensorModule.serve_axon` | `{netuid, version, ip, port, ip_type: 4\|6, protocol, placeholder1: 0, placeholder2: 0}` | being built in 4.5.0; `ip` as a decimal string; signed by the hotkey. `ip: "0", port: 1` clears it |
| `SubtensorModule.serve_axon_tls` | as `serve_axon`, plus `certificate: "0x…"` | being built in 4.5.0 |
| `SubtensorModule.serve_prometheus` | `{netuid, version, ip, port, ip_type: 4\|6}` | being built in 4.5.0; signed by the hotkey |
| `SubtensorModule.set_service` | `{netuid, hotkey, url: "0x…"}` | being built in 4.5.0; the url's UTF-8 bytes: empty, or http(s), at most 256 bytes |
| `Staking.validate` | `{prefs: {commission, blocked}}` | being built in 4.5.0; `commission` in billionths (Perbill), at most `"1000000000"` |
| `SubtensorModule.start_call` | `{netuid}` | being built in 4.5.0; the subnet's owner only |
| `SubtensorModule.try_associate_hotkey` | `{hotkey}` | being built in 4.5.0; the hotkey gets the unseen-address stop |
| `SubtensorModule.set_mechanism_weights` | `{netuid, mecid, dests: uid[], weights: u16[], version_key}` | being built in 4.5.0; signed by the hotkey; at most 2,500 rows, no uid twice |
| `SubtensorModule.set_identity` | `{name, url, github_repo, image, discord, description, additional}` | being built in 4.5.0; every field is text (the wallet writes it as UTF-8), all of them sent, `""` clears one; the name can't be empty |
| `SubtensorModule.set_subnet_identity` | `{netuid, subnet_name, github_repo, subnet_contact, subnet_url, discord, description, logo_url, additional}` | being built in 4.5.0; as `set_identity`; the subnet's owner only |
| `SubtensorModule.move_stake` | `{origin_hotkey, destination_hotkey, origin_netuid, destination_netuid, alpha_amount}` | being built in 4.5.0; the two netuids must be the same |
| `Balances.transfer_keep_alive` | `{dest, value}` | being built in 4.5.0; `value` in billionths of a SILT; an address the wallet hasn't seen gets the stop screen |
| `Balances.transfer_allow_death` | `{dest, value}` | being built in 4.5.0; as `transfer_keep_alive`, and the review says the account can be closed |
| `Commitments.set_commitment_to` | `{netuid, mecid, channel, hotkey, info, max_burn}` | being built in 4.5.0; `info` is `{fields: []}` to clear, or one piece `{fields: [{RawN: "0x…"}]}` (N its length, 1 to 128) or `{fields: [{BigRaw: "0x…"}]}`, always 0x-hex; hashes and timelocked data are refused; `max_burn` in billionths of a SILT |
| `SubtensorModule.burned_register` | `{netuid, hotkey}` | being built in 4.5.0; the wallet reads the subnet's current burn and its cap (MaxBurn) for the review, and won't sign without them or if free SILT is below the burn plus the fee |

- **Unstaking a nominator** (Silt rule): `unbond` releases the SILT at once when the account
  isn't a validator and hasn't been one in the last 28 eras. Unstaking during an era forfeits
  that era's reward on the part unstaked. The wallet says this in the preview.
- Anything not in the table → `failed` with `UnsupportedCall`, before any prompt.
- On Silt mainnet (from 4.5.0), a call in the table is signed only while its shape on the chain
  (pallet and call index, and the full tree of its argument types) is the one that was reviewed.
  After an upgrade that changes it, it fails with `UnsupportedCall` and is left out of
  `capabilities().calls` until the new shape has been reviewed. Testnet is not pinned.
- The wallet always refuses `Sudo`, `Utility` batches, `Proxy`, `Multisig`, `AdminUtils`,
  `Balances.transfer_*`, `SubtensorModule.transfer_alpha` and any other call that sends funds to
  another account. Transfers are made in the wallet itself.
- Bad or missing args → `failed` with `BadArgs`, and `message` names the field.

### Error codes

| code | meaning |
|---|---|
| `Rejected` | the user said no |
| `Unauthorized` | origin not allowed, not connected, or revoked |
| `WrongNetwork` | `genesisHash` differs from the wallet's network |
| `UnknownAccount` | `address` isn't one of the accounts shared with this origin |
| `AdvancedNotAllowed` | a developer call where the wallet doesn't allow them (any chain but the Silt testnet, or the person hasn't allowed this site) |
| `UnsupportedCall` | the call isn't in the table above, or (mainnet) changed in an upgrade |
| `BadArgs` | the args don't encode for this runtime |
| `InsufficientFee` | not enough free SILT for the fee |
| `Locked` | the user closed the unlock prompt |
| `ChainError` | the call failed on chain; `message` is `Pallet.Error: docs` |
| `Dropped` | the node dropped or rejected the transaction, or it wasn't included in time |

## 4. Rules for the page

- Never ask for or handle a seed, key or password.
- Store only the connected addresses (for a silent reconnect on the next visit).
- Read balances, the book and staking from your own RPC node, not through the wallet.
- Show "siltapp is an interface to the on-chain order book; your wallet signs every order" on
  Trade and in the connect dialog.

## 5. How the wallet does it (for reviewers)

- A content script runs in every page at `document_start` and injects `page.js`. It relays
  messages only between that page and the background, tagged with the page's origin as the
  browser reports it (`sender.origin`), never as the page claims.
- The background keeps authorized sites in `chrome.storage.local` (`siltSites`): origin, the
  accounts shared, and when. It checks the origin on every message.
- A prompt opens as a small wallet window. Approving a `submit` runs the same review panel as the
  wallet's own screens: compose the call from the runtime metadata, decode those bytes back into
  plain words, show the SILT fee and balance, sign in the background, and submit.

## Developer calls (4.5.0, testnet only)

Being built in 4.5.0. A site may send `advanced: true` with a call that has no screen of its own.
The wallet signs it only when all of these hold:

- the wallet's own node is on the Silt testnet (by its genesis hash, not the page's claim);
- the person has turned on Subnet developer mode, and "Allow developer calls" for this site in
  Connected sites (both off by default; a site can't reach either);
- the call is in an allowed pallet (SubtensorModule, Staking, OrderBook, Commitments, Session),
  or is `System.remark`/`remark_with_event`, or a plain `Utility.batch`/`batch_all` of such calls,
  and isn't on the wallet's deny list (swaps, transfers of stake or alpha, burns, locks, calls for
  another account, encrypted weight commits, root and `sudo_`/`force_` calls, and others);
- no argument carries opaque or encrypted data, or another call, by the chain's own types. A batch
  carries calls one level deep only: a call inside a batch can't carry calls of its own;
- the payee rule holds (Staked or Stash only), inside batches too.

A batch's calls are written like the outer call: `{pallet, method, args}`.
