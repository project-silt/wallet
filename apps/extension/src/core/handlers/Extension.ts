import { AccountsHandler } from "../domains/accounts"
import AppHandler from "../domains/app/handler"
import { DappHandler } from "../domains/dapp/handler"
import MnemonicHandler from "../domains/mnemonics/handler"
import { ExtensionHandler } from "../libs/Handler"
import type { MessageTypes, RequestType, ResponseType } from "../types"
import type { Port, RequestIdOnly } from "../types/base"
import type { ExtensionStore } from "./stores"
import { unsubscribe } from "./subscriptions"

export default class Extension extends ExtensionHandler {
  readonly #routes: Record<string, ExtensionHandler> = {}
  #autoLockMinutes: number | undefined = undefined
  #settingsHydrated = false

  constructor(stores: ExtensionStore) {
    super(stores)

    // routing to sub-handlers
    this.#routes = {
      accounts: new AccountsHandler(stores),
      app: new AppHandler(stores),
      dapp: new DappHandler(stores),
      mnemonics: new MnemonicHandler(stores),
    }

    // connect auto lock timeout setting to the password store
    //
    // On service worker startup there is a race between the settings observable
    // (which fires when settings load from storage) and PasswordStore.hasPassword()
    // (which determines isLoggedIn from session storage). Either signal may
    // resolve first. Both subscriptions below call resetAutolockTimer so that the
    // autolock alarm is created as soon as BOTH conditions are met, regardless
    // of resolution order.
    //
    // Both subscriptions use preserveExisting during startup so that a service
    // worker restart doesn't extend a nearly-expired alarm back to full duration.
    // After the initial settings hydration, the settings subscription switches to
    // normal replacement so that user changes take effect immediately.
    // The settings subscription also skips calling resetAutolockTimer when
    // autoLockMinutes hasn't changed, to avoid extending the timer on unrelated
    // settings updates.
    this.stores.settings.observable.subscribe(({ autoLockMinutes }) => {
      const isInitialHydration = !this.#settingsHydrated
      this.#settingsHydrated = true

      // Skip if autoLockMinutes hasn't changed (unrelated settings update)
      if (!isInitialHydration && autoLockMinutes === this.#autoLockMinutes) return

      this.#autoLockMinutes = autoLockMinutes
      this.stores.password.resetAutolockTimer(this.#autoLockMinutes, {
        preserveExisting: isInitialHydration,
      })
    })

    stores.password.isLoggedIn.subscribe(() => {
      this.stores.password.resetAutolockTimer(this.#autoLockMinutes, { preserveExisting: true })
    })

    this.cleanup()
  }

  private cleanup() {
    // remove legacy entries from localStorage
    return chrome.storage.local.remove([
      "chains",
      "ethereumNetworks",
      "tokens",
      "balances",
      "metadata",
      "transactions",
    ])
  }

  public async handle<TMessageType extends MessageTypes>(
    id: string,
    type: TMessageType,
    request: RequestType<TMessageType>,
    port: Port
  ): Promise<ResponseType<TMessageType>> {
    // --------------------------------------------------------------------
    // First try to unsubscribe                          ------------------
    // --------------------------------------------------------------------
    if (type === "pri(unsubscribe)") {
      const { id: unsubscribeId } = request as RequestIdOnly
      unsubscribe(unsubscribeId)
      return null
    }
    // --------------------------------------------------------------------
    // Then try known sub-handlers based on prefix of message ------------
    // --------------------------------------------------------------------
    try {
      const routeKey = type.split("pri(")[1].split(".")[0]
      const subhandler = this.#routes[routeKey]
      if (subhandler) return subhandler.handle(id, type, request, port)
    } catch {
      throw new Error(`Unable to handle message of type ${type}`)
    }

    // --------------------------------------------------------------------
    // Then try remaining which are present in this class
    // --------------------------------------------------------------------
    switch (type) {
      // Ensures that the background script remains open when the UI is also open (especially on firefox)
      case "pri(keepalive)":
        return true

      // Keeps the wallet unlocked for N (user-definable) minutes after the last user interaction
      case "pri(keepunlocked)":
        // Restart the autolock timer when the user interacts with the wallet UI
        this.stores.password.resetAutolockTimer(this.#autoLockMinutes)
        return true

      default:
        throw new Error(`Unable to handle message of type ${type}`)
    }
  }
}
