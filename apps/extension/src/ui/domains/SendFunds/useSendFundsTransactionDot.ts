import type { Token } from "@talismn/chaindata-provider"
import { transferAlpha, transferSilt, transferStake } from "@ui/silt/chain/calls"
import { maxSilt } from "@ui/silt/chain/maxSend"
import { type AlphaPosition, alphaPositions, siltBalance } from "@ui/silt/chain/reads"
import { sendableStake, stakeAvailability, stakeTransfersOn } from "@ui/silt/chain/sendStake"
import { estimateFee, type SiltCall } from "@ui/silt/chain/tx"
import { showAmount, toBig } from "@ui/silt/chain/units"
import { LIVE } from "@ui/silt/live"
import { useSiltQuery } from "@ui/silt/useSiltQuery"
import type { SiltDraft } from "@ui/silt/useSiltReview"
import { useToken } from "@ui/state/chaindata"
import { useMemo } from "react"
import type { SendFundsTransactionProps } from "./types"
import { useFeeToken } from "./useFeeToken"

const transferCall = (token: Token, to: string, value: bigint, hotkey?: string): SiltCall => {
  if (token.type === "substrate-native") return transferSilt(to, value)
  if (token.hotkey) throw new Error("Unstake these tokens before sending them.")
  // staked alpha changes hands and stays staked with the same validator (4.4.3)
  if (hotkey) return transferStake(to, hotkey, token.netuid, value)
  return transferAlpha(to, token.netuid, value)
}

/** Staked alpha that is chosen: how much of it can go, and whether the subnet allows it. */
export type StakeSend = { hotkey: string; staked: bigint; locked: bigint; transfersOff: boolean }

/** Fee, largest amount and smallest amount of a transfer, all read from the chain. */
export const useSendFundsTransactionDot = ({
  tokenId,
  from,
  to,
  value,
  sendMax,
  hotkey,
}: SendFundsTransactionProps) => {
  const token = useToken(tokenId)
  const feeToken = useFeeToken(tokenId)

  const { data, error, isLoading, isRefetching } = useSiltQuery(
    ["transfer", token?.id, from, to, value, sendMax, hotkey],
    async ({ client }) => {
      if (!token || !from || !to) return null
      const rt = await client.runtime()
      const feeOf = async (amount: bigint) => {
        const { pallet, name, params } = transferCall(token, to, amount, hotkey)
        return estimateFee(client, rt.composeCall(pallet, name, params))
      }

      if (token.type !== "substrate-native") {
        const position: AlphaPosition | undefined = (await alphaPositions(client, from)).find(
          (p) => p.netuid === token.netuid
        )
        if (hotkey) {
          const staked = position?.staked.find((s) => s.hotkey === hotkey)?.amount ?? 0n
          const [availability, on] = await Promise.all([
            stakeAvailability(client, from, token.netuid),
            stakeTransfersOn(client, token.netuid),
          ])
          // only what is above a conviction lock is offered (StakeUnavailable otherwise)
          const { max, locked } = sendableStake(staked, availability)
          const stake: StakeSend = { hotkey, staked, locked, transfersOff: !on }
          const fee = await feeOf(sendMax ? max : BigInt(value ?? "0"))
          return { fee, max, minimum: 0n, position, stake }
        }
        const max = position?.free ?? 0n
        return {
          fee: await feeOf(sendMax ? max : BigInt(value ?? "0")),
          max,
          minimum: 0n,
          position,
        }
      }

      const [balance, recipient] = await Promise.all([
        siltBalance(client, from),
        siltBalance(client, to),
      ])
      const existential = toBig(rt.constant("Balances", "ExistentialDeposit"))
      const maxFee = await feeOf(maxSilt(balance, 0n, 0n))
      return {
        fee: sendMax ? maxFee : await feeOf(BigInt(value ?? "0")),
        max: maxSilt(balance, existential, maxFee),
        // an account that holds nothing yet must receive at least this
        minimum: recipient.free + recipient.reserved > 0n ? 0n : existential,
      }
    },
    { enabled: !!token && !!from && !!to, refetchInterval: LIVE.figures }
  )

  const genesis = useSiltQuery(["genesis"], async (c) => c.genesis).data

  const payload = useMemo<SiltDraft | undefined>(() => {
    if (!token || !from || !to || !data || !genesis) return undefined
    const amount = sendMax ? data.max : BigInt(value ?? "0")
    if (amount <= 0n) return undefined
    return {
      address: from,
      genesis,
      call: transferCall(token, to, amount, hotkey),
      summary: hotkey
        ? `Send ${showAmount(amount)} ${token.symbol}, staked`
        : `Send ${showAmount(amount)} ${token.symbol}`,
    }
  }, [data, from, genesis, sendMax, to, token, value, hotkey])

  if (!token) return null

  return {
    platform: "polkadot" as const,
    isLoading,
    isRefetching,
    error,

    payload,

    maxAmount: data ? data.max.toString() : null,
    minAmount: data ? data.minimum.toString() : null,
    estimatedFee: data ? data.fee.toString() : null,
    feeTokenId: feeToken?.id,
    /** the account's alpha on this subnet: the choice between unstaked and staked */
    position: data && "position" in data ? data.position : undefined,
    stake: data && "stake" in data ? data.stake : undefined,
  }
}
