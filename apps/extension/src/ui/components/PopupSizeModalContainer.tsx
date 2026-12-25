import { cn } from "@ui/util/cn"
import { IS_POPUP } from "@ui/util/constants"
import type { FC, PropsWithChildren } from "react"

/**
 * A window of the popup's size. `grows`: on a page it is as high as what is in it, up to the
 * height of the page, before anything in it has to scroll.
 */
export const PopupSizeModalContainer: FC<
  PropsWithChildren<{ id: string; className?: string; grows?: boolean }>
> = ({ id, className, grows, children }) => {
  return (
    <div
      id={id} // containerId for sub modals
      className={cn(
        "relative w-100 max-w-dvw overflow-hidden bg-black-primary",
        grows && !IS_POPUP ? "flex max-h-[calc(100dvh-2rem)] flex-col" : "h-150 max-h-dvh",
        grows && IS_POPUP && "flex flex-col",
        !IS_POPUP && "rounded-lg border border-grey-800 shadow-xs",
        className
      )}
    >
      {children}
    </div>
  )
}
