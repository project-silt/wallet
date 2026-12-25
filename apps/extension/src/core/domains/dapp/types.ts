// SPDX-License-Identifier: GPL-3.0-or-later
// Messages between the wallet's own pages and the background for the dApp connection (D8).
import type { DappError, TxStatus } from "@common/siltDapp"
import type { DappRequestView, Sites } from "./service"

export type { DappRequestView, Sites }

export interface DappMessages {
  "pri(dapp.requests.subscribe)": [null, boolean, DappRequestView[]]
  "pri(dapp.shown)": [{ id: string }, boolean]
  "pri(dapp.connect.approve)": [{ id: string; accounts: string[] }, boolean]
  "pri(dapp.reject)": [{ id: string; error: DappError }, boolean]
  "pri(dapp.status)": [{ id: string; status: TxStatus }, boolean]
  "pri(dapp.sites.subscribe)": [null, boolean, Sites]
  "pri(dapp.sites.revoke)": [{ origin: string }, boolean]
  "pri(dapp.sites.accounts)": [{ origin: string; accounts: string[] }, boolean]
  "pri(dapp.sites.advanced)": [{ origin: string; on: boolean }, boolean]
  /** the popup's site bar: connect the open Silt site from the wallet (4.5.0) */
  "pri(dapp.sites.connect)": [{ origin: string; accounts: string[] }, boolean]
}
