import { IS_FIREFOX, UNKNOWN_TOKEN_URL } from "@common/constants"
import { cn } from "@ui/util/cn"
import { type CSSProperties, type FC, useId } from "react"

export const AssetLogo: FC<{
  tokenId?: string
  className?: string
  style?: CSSProperties
  url?: string | null
}> = ({ tokenId, className, style, url }) => {
  const rid = useId()
  const src = url || UNKNOWN_TOKEN_URL

  // use url as key to reset dom element in case url changes, otherwise onError can't fire again
  return (
    <img
      key={`${rid}::${src}`}
      data-id={tokenId}
      src={src}
      className={cn("relative block aspect-square w-[1em] shrink-0", "rounded-full", className)}
      style={style}
      alt=""
      crossOrigin={IS_FIREFOX ? undefined : "anonymous"}
      loading="lazy" // defers download, helps performance especially in token pickers
    />
  )
}
