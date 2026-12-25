export type SendFundsTransactionProps = {
  tokenId: string | undefined
  from: string | undefined
  to: string | undefined
  value: string | undefined
  sendMax: boolean
  allowReap: boolean
  /** send alpha staked behind this validator (transfer_stake) */
  hotkey?: string
}
