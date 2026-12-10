// SPDX-License-Identifier: GPL-3.0-or-later
// Messages from the wallet pages to the background. Adapted from Talisman Wallet v3.7.1.
import PortMessageService from "@common/PortMessageService"
import type {
  RequestAddExternal,
  SiltAccountRequest,
  SiltSignRequest,
} from "@core/domains/accounts/types"
import type { ChangePasswordStatusUpdate, LoggedinType } from "@core/domains/app/types"
import type { DappRequestView, Sites } from "@core/domains/dapp/types"
import type { DappError, TxStatus } from "@common/siltDapp"
import type { RequestSetVerifierCertificateMnemonic } from "@core/domains/mnemonics/types"
import type { Account, Mnemonic } from "@talismn/keyring"

const messageService = new PortMessageService()
const send = messageService.sendMessage.bind(messageService)

export const api = {
  keepalive: () => send("pri(keepalive)"),
  keepunlocked: () => send("pri(keepunlocked)"),
  unsubscribe: (id: string) => send("pri(unsubscribe)", { id }),

  // app
  onboardCreatePassword: (pass: string, passConfirm: string) =>
    send("pri(app.onboardCreatePassword)", { pass, passConfirm }),
  authenticate: (pass: string) => send("pri(app.authenticate)", { pass }),
  lock: () => send("pri(app.lock)"),
  changePassword: (currentPw: string, newPw: string, newPwConfirm: string) =>
    send("pri(app.changePassword)", { currentPw, newPw, newPwConfirm }),
  changePasswordSubscribe: (
    currentPw: string,
    newPw: string,
    newPwConfirm: string,
    cb: (val: ChangePasswordStatusUpdate) => void
  ) =>
    messageService.subscribe(
      "pri(app.changePassword.subscribe)",
      { currentPw, newPw, newPwConfirm },
      cb
    ),
  checkPassword: (password: string) => send("pri(app.checkPassword)", { password }),
  authStatus: () => send("pri(app.authStatus)"),
  authStatusSubscribe: (cb: (val: LoggedinType) => void) =>
    messageService.subscribe("pri(app.authStatus.subscribe)", null, cb),
  dashboardOpen: (route: string) => send("pri(app.dashboardOpen)", { route }),
  onboardOpen: () => send("pri(app.onboardOpen)"),
  popupOpen: (argument?: string) => send("pri(app.popupOpen)", argument),
  promptLogin: () => send("pri(app.promptLogin)"),
  resetWallet: () => send("pri(app.resetWallet)"),

  // dApp connection (WALLET-DAPP-API.md)
  dappRequestsSubscribe: (cb: (requests: DappRequestView[]) => void) =>
    messageService.subscribe("pri(dapp.requests.subscribe)", null, cb),
  dappShown: (id: string) => send("pri(dapp.shown)", { id }),
  dappApproveConnect: (id: string, accounts: string[]) =>
    send("pri(dapp.connect.approve)", { id, accounts }),
  dappReject: (id: string, error: DappError) => send("pri(dapp.reject)", { id, error }),
  dappStatus: (id: string, status: TxStatus) => send("pri(dapp.status)", { id, status }),
  dappSitesSubscribe: (cb: (sites: Sites) => void) =>
    messageService.subscribe("pri(dapp.sites.subscribe)", null, cb),
  dappRevoke: (origin: string) => send("pri(dapp.sites.revoke)", { origin }),

  // accounts
  accountsSubscribe: (cb: (accounts: Account[]) => void) =>
    messageService.subscribe("pri(accounts.subscribe)", null, cb),
  siltPreviewAccount: (request: SiltAccountRequest) => send("pri(accounts.silt.preview)", request),
  siltAddAccount: (request: SiltAccountRequest) => send("pri(accounts.silt.add)", request),
  siltSign: (request: SiltSignRequest) => send("pri(accounts.silt.sign)", request),
  siltExportLegacy: (address: string, password: string, backupPassword: string) =>
    send("pri(accounts.silt.exportLegacy)", { address, password, backupPassword }),
  accountAddExternal: (request: RequestAddExternal) => send("pri(accounts.add.external)", request),
  accountForget: (address: string) => send("pri(accounts.forget)", { address }),
  accountRename: (address: string, name: string) => send("pri(accounts.rename)", { address, name }),
  accountExternalSetIsPortfolio: (address: string, isPortfolio: boolean) =>
    send("pri(accounts.external.setIsPortfolio)", { address, isPortfolio }),

  // recovery phrases
  mnemonicsSubscribe: (cb: (mnemonics: Mnemonic[]) => void) =>
    messageService.subscribe("pri(mnemonics.subscribe)", null, cb),
  mnemonicUnlock: (mnemonicId: string, password: string) =>
    send("pri(mnemonics.unlock)", { mnemonicId, password }),
  mnemonicConfirm: (mnemonicId: string, confirmed: boolean) =>
    send("pri(mnemonics.confirm)", { mnemonicId, confirmed }),
  mnemonicRename: (mnemonicId: string, name: string) =>
    send("pri(mnemonics.rename)", { mnemonicId, name }),
  mnemonicDelete: (mnemonicId: string) => send("pri(mnemonics.delete)", { mnemonicId }),
  validateMnemonic: (mnemonic: string) => send("pri(mnemonics.validateMnemonic)", mnemonic),
  setVerifierCertMnemonic: (options: RequestSetVerifierCertificateMnemonic) =>
    send("pri(mnemonics.setVerifierCertMnemonic)", options),
}

export type Api = typeof api
