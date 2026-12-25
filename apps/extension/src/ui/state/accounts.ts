import type { Trees } from "@core/domains/accounts/helpers.catalog"
import { accountsCatalogStore } from "@core/domains/accounts/store.catalog"
import type { Account } from "@core/domains/keyring/exports"
import {
  isAccountNotContact,
  isAccountOfType,
  isAccountOwned,
  isAccountPortfolio,
} from "@core/domains/keyring/exports"
import { bind } from "@react-rxjs/core"
import { normalizeAddress } from "@talismn/crypto"
import { api } from "@ui/api"
import { map, Observable, shareReplay } from "rxjs"

import { debugObservable } from "./util/debugObservable"

export const accounts$ = new Observable<Account[]>((subscriber) => {
  const unsubscribe = api.accountsSubscribe((accounts) => {
    subscriber.next(accounts)
  })
  return () => unsubscribe()
}).pipe(debugObservable("accounts$"), shareReplay(1))

// Folders and order live in this page's own store; keep it in step with the keyring.
accounts$.subscribe((accounts) => accountsCatalogStore.syncAccounts(accounts))

export const accountsCatalog$ = accountsCatalogStore.observable.pipe(
  map((trees): Trees => ({ portfolio: trees.portfolio ?? [], watched: trees.watched ?? [] })),
  debugObservable("accountsCatalog$"),
  shareReplay(1)
)

export const [useAccountsCatalog] = bind(accountsCatalog$)

export const accountsMap$ = accounts$.pipe(
  map((accounts) =>
    Object.fromEntries(accounts.map((account) => [normalizeAddress(account.address), account]))
  )
)

export const [useAccountsMap] = bind(accountsMap$)

const [useAccountByAddress, _getAccountByAddress$] = bind((address: string | null | undefined) =>
  accountsMap$.pipe(
    map((accountsMap) => {
      if (!address) return null
      const normalizedAddress = normalizeAddress(address)
      return accountsMap[normalizedAddress] ?? null
    })
  )
)

export type AccountCategory = "all" | "watched" | "owned" | "portfolio" | "all-except-contacts"

export const [useAccounts, getAccountsByCategory$] = bind(
  (category: AccountCategory = "all-except-contacts") =>
    accounts$.pipe(
      map((accounts) => {
        switch (category) {
          case "portfolio":
            return accounts.filter(isAccountPortfolio)
          case "watched":
            return accounts.filter((acc) => isAccountOfType(acc, "watch-only"))
          case "owned":
            return accounts.filter(isAccountOwned)
          case "all-except-contacts":
            return accounts.filter(isAccountNotContact)
          case "all":
            return accounts
        }
      })
    )
)

export { useAccountByAddress }
