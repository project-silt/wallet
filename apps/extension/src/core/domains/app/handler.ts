import { DEBUG, TEST } from "@common/constants"
import { assert } from "@polkadot/util"
import { sleep } from "@talismn/util"
import { BehaviorSubject } from "rxjs"
import { genericSubscription } from "../../handlers/subscriptions"
import { ExtensionHandler } from "../../libs/Handler"
import { windowManager } from "../../libs/WindowManager"
import type { MessageTypes, RequestTypes, ResponseType } from "../../types"
import type { Port } from "../../types/base"
import { keyringStore } from "../keyring/store"
import type { PasswordStoreData } from "./store.password"
import type {
  ChangePasswordStatusUpdate,
  ChangePasswordStatusUpdateType,
  LoggedinType,
  RequestLogin,
  RequestOnboardCreatePassword,
  RequestRoute,
} from "./types"
import { ChangePasswordStatusUpdateStatus } from "./types"

export default class AppHandler extends ExtensionHandler {
  #creatingPassword: Promise<unknown> = Promise.resolve()

  /** One at a time: of two onboarding tabs, the second finds the first one's password. */
  private createPassword(request: RequestOnboardCreatePassword): Promise<boolean> {
    const result = this.#creatingPassword.then(() => this.createPasswordNow(request))
    this.#creatingPassword = result.catch(() => {})
    return result
  }

  private async createPasswordNow({
    pass,
    passConfirm,
  }: RequestOnboardCreatePassword): Promise<boolean> {
    if (!(DEBUG || TEST)) await sleep(1000)
    assert(pass, "Password cannot be empty")
    assert(passConfirm, "Password confirm cannot be empty")

    assert(pass === passConfirm, "Passwords do not match")
    assert(pass.length >= 8, "Password must be at least 8 characters long")

    const accounts = await keyringStore.getAccounts()
    assert(!accounts.length, "Accounts already exist")
    // another onboarding tab may have set one: it must not be replaced
    assert(!(await this.stores.password.get("secret")), "You've already set your password")

    const {
      password: transformedPw,
      salt,
      secret,
      check,
    } = await this.stores.password.createPassword(pass)
    assert(transformedPw, "Password creation failed")

    this.stores.password.setPassword(transformedPw)
    await this.stores.password.set({ isTrimmed: false, isHashed: true, salt, secret, check })

    return true
  }

  private async authenticate({ pass }: RequestLogin): Promise<boolean> {
    if (!(DEBUG || TEST)) await sleep(1000)

    try {
      const { secret, check } = await this.stores.password.get()
      if (!secret || !check) {
        const transformedPassword = await this.stores.password.transformPassword(pass)

        // attempt to log in via the legacy method

        // we can now set up the auth secret
        this.stores.password.setPassword(transformedPassword)
        await this.stores.password.setupAuthSecret(transformedPassword)
      } else {
        await this.stores.password.authenticate(pass)
      }
      // start the autolock timer
      this.stores.settings
        .get()
        .then(({ autoLockMinutes }) => this.stores.password.resetAutolockTimer(autoLockMinutes))

      return true
    } catch {
      this.stores.password.clearPassword()
      return false
    }
  }

  private authStatus(): LoggedinType {
    return this.stores.password.isLoggedIn.value
  }

  private lock(): LoggedinType {
    this.stores.password.clearPassword()
    return this.authStatus()
  }

  private async changePassword(
    id: string,
    port: Port,
    withProgress: boolean,
    { currentPw, newPw, newPwConfirm }: RequestTypes["pri(app.changePassword)"]
  ) {
    const progressObservable = new BehaviorSubject<ChangePasswordStatusUpdate>({
      status: ChangePasswordStatusUpdateStatus.VALIDATING,
    })

    const updateProgress = (val: ChangePasswordStatusUpdateType, message?: string) =>
      progressObservable.next({ status: val, message })

    // Only for the message that asks for it: the other one's promise would resolve with the first
    // progress report (audit CP-5).
    if (withProgress)
      genericSubscription<"pri(app.changePassword.subscribe)">(id, port, progressObservable)
    try {
      // only allow users who have confirmed backing up their recovery phrase to change PW
      const mnemonics = await keyringStore.getMnemonics()
      const mnemonicsUnconfirmed = mnemonics.some((m) => !m.confirmed)
      assert(
        !mnemonicsUnconfirmed,
        "Please back up all recovery words before you change your password."
      )

      // check given PW
      await this.stores.password.checkPassword(currentPw)

      // test if the two inputs of the new password are the same
      assert(newPw === newPwConfirm, "New password and new password confirmation must match")
      assert(newPw.length >= 8, "Password must be at least 8 characters long")

      updateProgress(ChangePasswordStatusUpdateStatus.PREPARING)
      const isHashedAlready = await this.stores.password.get("isHashed")

      // biome-ignore lint/suspicious/noImplicitAnyLet: legacy
      let hashedNewPw, newSalt
      if (isHashedAlready) hashedNewPw = await this.stores.password.getHashedPassword(newPw)
      else {
        // need to create a new password and salt
        const { salt, password } = await this.stores.password.createPassword(newPw)
        hashedNewPw = password
        newSalt = salt
      }

      // compute new keyring password
      const transformedPw = await this.stores.password.transformPassword(currentPw)

      // precompute password check data so we dont attempt to change keyring password if this fails
      const secretResult = await this.stores.password.createAuthSecret(hashedNewPw)

      // the change is atomic: if this breaks then local storage wont be updated, we dont need to bother with a backup/restore mechanism
      updateProgress(ChangePasswordStatusUpdateStatus.KEYPAIRS)
      await keyringStore.changePassword(transformedPw, hashedNewPw)

      // update password storage
      updateProgress(ChangePasswordStatusUpdateStatus.AUTH)
      const pwStoreData: Partial<PasswordStoreData> = {
        ...secretResult,
        isTrimmed: false,
        isHashed: true,
      }
      if (newSalt) {
        pwStoreData.salt = newSalt
      }
      await this.stores.password.set(pwStoreData)
      // The wallet may have locked meanwhile, and then it stays locked (audit CP-5).
      if (this.stores.password.isLoggedIn.value === "TRUE")
        this.stores.password.setPassword(hashedNewPw)
      updateProgress(ChangePasswordStatusUpdateStatus.DONE)

      return true
    } catch (error) {
      updateProgress(ChangePasswordStatusUpdateStatus.ERROR, (error as Error).message)
      throw error
    }
  }

  private async checkPassword({ password }: RequestTypes["pri(app.checkPassword)"]) {
    await this.stores.password.checkPassword(password)
    return true
  }

  private async resetWallet() {
    await keyringStore.reset()
    await this.stores.password.reset()
    await this.stores.app.set({ onboarded: "FALSE" })
    await windowManager.openOnboarding()

    return true
  }

  private async dashboardOpen({ route }: RequestRoute): Promise<boolean> {
    if (!(await this.stores.app.getIsOnboarded())) return this.onboardOpen()
    return windowManager.openDashboard({ route })
  }

  private async onboardOpen(): Promise<boolean> {
    await windowManager.openOnboarding()
    return true
  }

  private popupOpen(argument?: string): boolean {
    windowManager.popupOpen(argument)
    return true
  }

  private promptLogin(): Promise<boolean> {
    return windowManager.promptLogin()
  }

  public async handle<TMessageType extends MessageTypes>(
    id: string,
    type: TMessageType,
    request: RequestTypes[TMessageType],
    port: Port
  ): Promise<ResponseType<TMessageType>> {
    switch (type) {
      // --------------------------------------------------------------------
      // app handlers -------------------------------------------------------
      // --------------------------------------------------------------------
      case "pri(app.onboardCreatePassword)":
        return this.createPassword(request as RequestOnboardCreatePassword)

      case "pri(app.authenticate)":
        return this.authenticate(request as RequestLogin)

      case "pri(app.authStatus)":
        return this.authStatus()

      case "pri(app.authStatus.subscribe)":
        return genericSubscription<"pri(app.authStatus.subscribe)">(
          id,
          port,
          this.stores.password.isLoggedIn
        )

      case "pri(app.lock)":
        return this.lock()

      case "pri(app.changePassword)":
      case "pri(app.changePassword.subscribe)":
        return await this.changePassword(
          id,
          port,
          type === "pri(app.changePassword.subscribe)",
          request as RequestTypes["pri(app.changePassword)"]
        )

      case "pri(app.checkPassword)":
        return await this.checkPassword(request as RequestTypes["pri(app.checkPassword)"])

      case "pri(app.dashboardOpen)":
        return await this.dashboardOpen(request as RequestRoute)

      case "pri(app.onboardOpen)":
        return this.onboardOpen()

      case "pri(app.popupOpen)":
        return this.popupOpen(request as string | undefined)

      case "pri(app.promptLogin)":
        return this.promptLogin()

      case "pri(app.resetWallet)":
        return this.resetWallet()

      default:
        throw new Error(`Unable to handle message of type ${type}`)
    }
  }
}
