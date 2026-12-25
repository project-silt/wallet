import { generateMnemonic as mnemonicGenerate } from "@talismn/crypto"
import { provideContext } from "@ui/util/provideContext"
import { useCallback, useState } from "react"

type BackupCreateResult = { mnemonic: string; confirmed: boolean } | null
type BackupCreateResultCallback = { resolve: (result: BackupCreateResult) => void }

export enum Stages {
  Acknowledgement = "Acknowledgement",
  Create = "Create",
  Verify = "Verify",
  Complete = "Complete",
}

const useMnemonicCreateProvider = () => {
  // keep data in state here to reuse same values if user closes and reopens modal
  const [confirmed, setConfirmed] = useState(false)
  // a Silt key is 32 bytes: always 24 words
  const [mnemonic] = useState<string>(mnemonicGenerate)
  const [stage, setStage] = useState(Stages.Acknowledgement)

  const [callback, setCallback] = useState<BackupCreateResultCallback>()

  const complete = useCallback(() => {
    if (!callback) return
    callback.resolve({ mnemonic, confirmed })
    setCallback(undefined)
  }, [mnemonic, callback, confirmed])

  const cancel = useCallback(() => {
    if (!callback) return
    callback.resolve(null)
    setCallback(undefined)
  }, [callback])

  const generateMnemonic = useCallback(() => {
    return new Promise<BackupCreateResult>((resolve) => {
      setCallback({ resolve })
    })
  }, [])

  return {
    mnemonic,
    isOpen: !!callback,
    cancel,
    complete,
    generateMnemonic,
    setConfirmed,
    stage,
    setStage,
  }
}

export const [MnemonicCreateModalProvider, useMnemonicCreateModal] =
  provideContext(useMnemonicCreateProvider)
