import { RepeatIcon } from "@talismn/icons"
import { cn } from "@ui/util/cn"

import type { FC } from "react"
import { useSwap } from "../SwapProvider"

export const ReverseButton: FC<{ className?: string }> = ({ className }) => {
  const { reverse } = useSwap()

  return (
    <button
      type="button"
      className={cn(
        "flex size-24 items-center justify-center",
        "rounded-full border-[3px] border-grey-900 bg-[color-mix(in_srgb,var(--color-primary)_14%,var(--color-black))] text-primary",
        "transition-colors hover:bg-[color-mix(in_srgb,var(--color-primary)_20%,var(--color-black))]",
        className
      )}
      onClick={reverse}
    >
      <RepeatIcon className="text-[20px]" />
    </button>
  )
}
