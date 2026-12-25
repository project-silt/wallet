// SPDX-License-Identifier: GPL-3.0-or-later
// The wallet window's side of the dApp connection: list and answer requests, manage sites.
import { Observable } from "rxjs"
import { genericSubscription } from "../../handlers/subscriptions"
import { ExtensionHandler } from "../../libs/Handler"
import type { MessageTypes, RequestTypes, ResponseType } from "../../types"
import type { Port } from "../../types/base"
import { removeConsoleAccess } from "./consoleAccess"
import {
  connectSiteFromWallet,
  dappService,
  readSites,
  revokeSite,
  setSiteAccounts,
  setSiteAdvanced,
} from "./service"

const sites$ = new Observable<Awaited<ReturnType<typeof readSites>>>((sub) => {
  const push = () => readSites().then((s) => sub.next(s))
  const onChange = (changes: Record<string, unknown>, area: string) => {
    if (area === "local" && "siltSites" in changes) push()
  }
  chrome.storage.onChanged.addListener(onChange)
  push()
  return () => chrome.storage.onChanged.removeListener(onChange)
})

export class DappHandler extends ExtensionHandler {
  public async handle<TMessageType extends MessageTypes>(
    id: string,
    type: TMessageType,
    request: RequestTypes[TMessageType],
    port: Port
  ): Promise<ResponseType<TMessageType>> {
    switch (type) {
      case "pri(dapp.requests.subscribe)":
        return genericSubscription<"pri(dapp.requests.subscribe)">(id, port, dappService.requests$)
      case "pri(dapp.shown)":
        dappService.markShown((request as RequestTypes["pri(dapp.shown)"]).id)
        return true
      case "pri(dapp.connect.approve)": {
        const r = request as RequestTypes["pri(dapp.connect.approve)"]
        await dappService.approveConnect(r.id, r.accounts)
        return true
      }
      case "pri(dapp.reject)": {
        const r = request as RequestTypes["pri(dapp.reject)"]
        dappService.reject(r.id, r.error)
        return true
      }
      case "pri(dapp.status)": {
        const r = request as RequestTypes["pri(dapp.status)"]
        dappService.status(r.id, r.status)
        return true
      }
      case "pri(dapp.sites.subscribe)":
        return genericSubscription<"pri(dapp.sites.subscribe)">(id, port, sites$)
      case "pri(dapp.sites.revoke)": {
        const { origin } = request as RequestTypes["pri(dapp.sites.revoke)"]
        await revokeSite(origin)
        // Silt Console (4.5.1): Disconnect removes its site access too
        await removeConsoleAccess(origin)
        return true
      }
      case "pri(dapp.sites.accounts)": {
        const r = request as RequestTypes["pri(dapp.sites.accounts)"]
        await setSiteAccounts(r.origin, r.accounts)
        return true
      }
      case "pri(dapp.sites.connect)": {
        const r = request as RequestTypes["pri(dapp.sites.connect)"]
        await connectSiteFromWallet(r.origin, r.accounts)
        return true
      }
      case "pri(dapp.sites.advanced)": {
        const r = request as RequestTypes["pri(dapp.sites.advanced)"]
        await setSiteAdvanced(r.origin, r.on === true)
        return true
      }
      default:
        throw new Error(`Unable to handle message of type ${type}`)
    }
  }
}
