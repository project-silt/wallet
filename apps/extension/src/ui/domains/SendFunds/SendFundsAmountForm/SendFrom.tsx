// SPDX-License-Identifier: GPL-3.0-or-later
// 4.4.3 (Lee): a subnet token can be sent from the unstaked balance, or staked, one choice per
// validator it is staked behind. Staked tokens stay staked with that validator for the receiver.
import { useSendFundsWizard } from "@ui/apps/popup/pages/SendFunds/context"
import { Dropdown } from "@ui/components/Dropdown"
import { ValidatorLabel } from "@ui/domains/Staking/shared/ValidatorLabel"
import { showAmount } from "@ui/silt/chain/units"
import { useValidatorLabels } from "@ui/silt/hooks"
import { type ReactNode, useEffect, useMemo } from "react"
import { useTranslation } from "react-i18next"

import { useSendFunds } from "../useSendFunds"
import { Container } from "./Container"

type Choice = { value: string; label: ReactNode }

export const SendFrom = () => {
  const { t } = useTranslation()
  const { set } = useSendFundsWizard()
  const { token, hotkey, transaction } = useSendFunds()
  const position = transaction?.position
  const stake = transaction?.stake
  const staked = useMemo(() => position?.staked ?? [], [position])
  // nothing unstaked: start on the largest stake, so the choice is never an empty balance
  const largest = useMemo(
    () => [...staked].sort((a, b) => (a.amount > b.amount ? -1 : 1))[0]?.hotkey,
    [staked]
  )
  useEffect(() => {
    if (!hotkey && position && position.free === 0n && largest) set("hotkey", largest)
  }, [hotkey, position, largest, set])
  const label = useValidatorLabels(
    staked.map((s) => s.hotkey),
    "hotkey"
  )

  if (token?.type !== "substrate-dtao" || (!staked.length && !hotkey)) return null
  const symbol = token.symbol

  const items: Choice[] = [
    {
      value: "",
      label: t("Unstaked {{symbol}} · {{amount}}", {
        symbol,
        amount: showAmount(position?.free ?? 0n),
      }),
    },
    ...staked.map((s) => ({
      value: s.hotkey,
      label: (
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="shrink-0">{t("Staked behind")}</span>
          <ValidatorLabel text={label(s.hotkey)} after={` · ${showAmount(s.amount)}`} />
        </span>
      ),
    })),
  ]
  const value = hotkey ?? ""

  return (
    <Container className="flex flex-col gap-3 px-8 py-4 text-xs" data-testid="send-from">
      <div className="flex items-center justify-between gap-8">
        <div className="shrink-0">{t("Send from")}</div>
        <Dropdown
          className="min-w-0 max-w-[75%] grow"
          buttonClassName="px-6 py-3 gap-4"
          optionClassName="px-6 py-3"
          items={items}
          propertyKey="value"
          propertyLabel="label"
          value={items.find((i) => i.value === value) ?? items[0]}
          onChange={(item) => item && set("hotkey", item.value)}
        />
      </div>
      {!!hotkey && (
        <div className="text-body-secondary leading-paragraph">
          {t("They stay staked with this validator. The receiver owns them and can unstake them.")}
        </div>
      )}
      {!!hotkey && !!stake?.locked && (
        <div className="text-alert-warn leading-paragraph" data-testid="send-from-locked">
          {t("{{amount}} {{symbol}} of this stake is locked and can't be sent.", {
            amount: showAmount(stake.locked),
            symbol,
          })}
        </div>
      )}
    </Container>
  )
}
