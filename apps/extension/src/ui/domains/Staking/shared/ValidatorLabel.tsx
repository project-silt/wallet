import { cn } from "@ui/util/cn"
import type { FC } from "react"

/** "Acme (5EPaW…kA3Yo)" in its two parts; an address alone has no name. */
const SHORT = /^(.*? )?(\(?5[^\s()…]{4}…[^\s()…]{4,5}\)?)$/

/** The two parts of a validator's label (validatorText): its name, and its short address. */
export const splitValidatorLabel = (text: string): { name: string; address: string } => {
  const [, name = "", address = ""] = SHORT.exec(text) ?? [undefined, text, ""]
  return { name: name.trimEnd(), address: address.replace(/^\((.*)\)$/, "$1") }
}

/**
 * A validator's name, with its short address small underneath; without a name, the address. Only
 * the name is ever cut: the address is what tells two of the same name apart (W7, VN-3).
 * `inline`: on one line, for a small button.
 */
export const ValidatorLabel: FC<{ text: string; after?: string; inline?: boolean }> = ({
  text,
  after = "",
  inline,
}) => {
  const { name, address } = splitValidatorLabel(text)
  const addressPart = !!address && (
    <span
      className={cn("shrink-0", !!name && "text-body-secondary text-xs leading-none")}
      data-testid="validator-address"
    >
      {/* a space at the end of the part that is cut wouldn't show */}
      {name && inline ? ` ${address}` : address}
    </span>
  )

  if (!name || inline)
    return (
      <span className="flex min-w-0 max-w-full items-baseline whitespace-pre">
        {!!name && <span className="truncate">{name}</span>}
        {addressPart}
        {!!after && <span className="shrink-0">{after}</span>}
      </span>
    )

  return (
    <span className="flex min-w-0 max-w-full flex-col gap-0.5">
      <span className="flex min-w-0 max-w-full whitespace-pre">
        <span className="truncate">{name}</span>
        {!!after && <span className="shrink-0">{after}</span>}
      </span>
      {addressPart}
    </span>
  )
}
