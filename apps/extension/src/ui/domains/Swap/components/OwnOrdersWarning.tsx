// SPDX-License-Identifier: GPL-3.0-or-later
import { type FC, useState } from "react"
import { useTranslation } from "react-i18next"
import type { OwnOrders } from "../own-orders"
import { SwapWarning } from "./SwapWarning"

/** The user's own orders this one may cancel: one box however many, with a list to open. */
export const OwnOrdersWarning: FC<{ orders: OwnOrders | undefined }> = ({ orders }) => {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  if (!orders) return null
  const { text, list } = orders

  return (
    <SwapWarning>
      {text}
      {list.length > 1 && (
        <>
          {" "}
          <button
            type="button"
            className="underline hover:text-body"
            aria-expanded={isOpen}
            onClick={() => setIsOpen((v) => !v)}
          >
            {isOpen ? t("Hide orders") : t("Show orders")}
          </button>
          {isOpen && (
            <span className="mt-3 block" data-testid="own-orders">
              {list.map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
            </span>
          )}
        </>
      )}
    </SwapWarning>
  )
}
