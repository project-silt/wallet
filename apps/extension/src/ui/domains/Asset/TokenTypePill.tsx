import type { Token } from "@talismn/chaindata-provider"
import { cn } from "@ui/util/cn"

import { type FC, useMemo } from "react"
import { useTranslation } from "react-i18next"

export const TokenTypePill: FC<{ type: Token["type"]; className?: string }> = ({
  type,
  className,
}) => {
  const { t } = useTranslation()

  const label = useMemo(() => {
    switch (type) {
      case "substrate-native":
        return t("Native")
      case "substrate-dtao":
        return t("Subnet")
    }
  }, [t, type])

  if (!label) return null

  return (
    <span
      data-testid="component-token-pill"
      className={cn("rounded-xs border px-2 py-1 text-body-disabled text-tiny", className)}
    >
      {label}
    </span>
  )
}
