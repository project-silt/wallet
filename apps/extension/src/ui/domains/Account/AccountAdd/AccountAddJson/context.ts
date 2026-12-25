import { log } from "@common/log"
import { assert } from "@polkadot/util"
import type { Balances } from "@talismn/balances"
import { isAddressEqual } from "@talismn/crypto"
import { api } from "@ui/api"
import { useBalancesByParams } from "@ui/hooks/useBalancesByParams"
import { useAccounts } from "@ui/state/accounts"
import { provideContext } from "@ui/util/provideContext"
import { useCallback, useEffect, useMemo, useState } from "react"

export type JsonImportAccount = {
  id: string
  address: string
  name: string
  selected: boolean
  isExisting: boolean
  balances: Balances
  isLoading: boolean
}

/** A Silt Wallet 3.x backup: one account, encrypted with the password it was exported with. */
type Backup = Record<string, unknown>

const useJsonAccountImportProvider = () => {
  const existingAccounts = useAccounts()
  const [json, setJson] = useState<string>()
  const [unlocked, setUnlocked] = useState<{ address: string; password: string }>()
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([])

  // biome-ignore lint/correctness/useExhaustiveDependencies: legacy
  useEffect(() => {
    setSelectedAccounts([])
    setUnlocked(undefined)
  }, [json])

  const file = useMemo<Backup | undefined>(() => {
    if (!json) return undefined

    try {
      return JSON.parse(json) as Backup
    } catch (err) {
      log.error("Invalid file", { err })
    }

    return undefined
  }, [json])

  const requiresFilePassword = useMemo(() => file && !unlocked, [file, unlocked])

  const unlockFile = useCallback(
    async (password: string) => {
      if (!file) return

      const { address } = await api.siltPreviewAccount({
        source: "legacy-backup",
        vault: file,
        backupPassword: password,
        name: "",
        curve: "silt-legacy-mldsa65",
      })

      setUnlocked({ address, password })
      if (!existingAccounts.some((a) => isAddressEqual(a.address, address)))
        setSelectedAccounts([address])
    },
    [existingAccounts, file]
  )

  const addressesAndTokens = useMemo(
    () => ({ addresses: unlocked ? [unlocked.address] : [], tokenIds: [] }),
    [unlocked]
  )
  const { balances, status } = useBalancesByParams({ addressesAndTokens })

  const accounts = useMemo<JsonImportAccount[] | undefined>(() => {
    if (!unlocked) return undefined
    const { address } = unlocked
    const isExisting = existingAccounts.some((a) => isAddressEqual(a.address, address))

    return [
      {
        id: address,
        address,
        name: BACKUP_ACCOUNT_NAME,
        isExisting,
        selected: !isExisting && selectedAccounts.includes(address),
        balances,
        isLoading: status !== "live",
      },
    ]
  }, [balances, existingAccounts, selectedAccounts, status, unlocked])

  const selectAccount = useCallback(
    (id: string, select: boolean) => {
      if (!accounts?.length || !id) return
      setSelectedAccounts((prev) => {
        if (select && accounts?.some((acc) => acc.id === id)) return [...prev, id]
        return prev.filter((a) => a !== id)
      })
    },
    [accounts]
  )

  const canImport = !!unlocked && !!selectedAccounts.length

  const importAccounts = useCallback(async () => {
    assert(selectedAccounts.length, "No accounts selected")
    assert(file && unlocked, "Unlock the file first")

    return [
      await api.siltAddAccount({
        source: "legacy-backup",
        vault: file,
        backupPassword: unlocked.password,
        name: BACKUP_ACCOUNT_NAME,
        curve: "silt-legacy-mldsa65",
      }),
    ]
  }, [file, selectedAccounts, unlocked])

  return {
    accounts,
    requiresFilePassword,
    canImport,
    setJson,
    selectAccount,
    unlockFile,
    importAccounts,
  }
}

/** The backup file holds no name. */
const BACKUP_ACCOUNT_NAME = "Mined SILT"

export const [JsonAccountImportProvider, useJsonAccountImport] = provideContext(
  useJsonAccountImportProvider
)
