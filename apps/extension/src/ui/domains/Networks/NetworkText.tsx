import type { FC } from "react"
import { useTranslation } from "react-i18next"

/** The network of a review, on every screen in the same words: is its SILT worth anything? */
export const NetworkText: FC<{ network: { name: string; isTest?: boolean } | undefined }> = ({
  network,
}) => {
  const { t } = useTranslation()
  if (!network) return "…"
  return (
    <>
      {network.name}
      {network.isTest && ` (${t("test SILT, no value")})`}
    </>
  )
}
