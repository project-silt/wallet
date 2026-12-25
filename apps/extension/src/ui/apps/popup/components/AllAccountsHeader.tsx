import type { Account } from "@core/domains/keyring/exports"
import { ChevronRightIcon, PopoutIcon } from "@talismn/icons"
import { TalismanOrbRectangle } from "@talismn/orb"
import { api } from "@ui/api"
import { TotalFiatBalance } from "@ui/apps/popup/components/TotalFiatBalance"
import { IconButton } from "@ui/components/IconButton"
import { useHoverDirty } from "@ui/hooks/reactUseCompat"
import { ThemeArtCard, useThemeArt } from "@ui/silt/ThemeArt"
import { cn } from "@ui/util/cn"
import { IS_EMBEDDED_POPUP } from "@ui/util/constants"
import { type FC, useCallback, useMemo, useRef } from "react"
import { useNavigate } from "react-router-dom"

export const AllAccountsHeader: FC<{ accounts: Account[] }> = ({ accounts }) => {
  const navigate = useNavigate()
  const handleClick = useCallback(() => navigate("/portfolio/tokens"), [navigate])
  const ref = useRef<HTMLDivElement>(null)
  const isHovered = useHoverDirty(ref)
  const disabled = useMemo(() => !accounts.length, [accounts.length])
  const art = useThemeArt()

  return (
    <div ref={ref} className="relative h-35 w-full" data-testid="balance-card">
      <button
        type="button"
        className={cn(
          "flex size-full items-center justify-end gap-4 overflow-hidden rounded-sm p-6 text-lg",
          "bg-black-secondary text-body-secondary transition-colors duration-75",
          !disabled && "hover:text-body"
        )}
        onClick={!disabled ? handleClick : undefined}
        disabled={disabled}
      >
        {art ? (
          <ThemeArtCard className="absolute top-0 left-0 z-0 size-full rounded-sm" />
        ) : (
          !disabled &&
          !!accounts?.[0]?.address && (
            <TalismanOrbRectangle
              seed={accounts[0].address}
              className="absolute top-0 left-0 z-0 size-full select-none rounded-sm opacity-30"
            />
          )
        )}
        {!disabled && (
          <ChevronRightIcon
            className={cn("z-10", art && "box-content rounded-full bg-black-secondary/90 p-1")}
          />
        )}
      </button>
      <TotalFiatBalance
        className="pointer-events-none absolute top-0 left-0 size-full p-6"
        mouseOver={isHovered}
        disabled={disabled}
      />
      {IS_EMBEDDED_POPUP && <PopoutButton />}
    </div>
  )
}

const PopoutButton: FC = () => {
  const handleClick = useCallback(() => {
    api.popupOpen("#/portfolio")
    window.close()
  }, [])

  return (
    <IconButton className="absolute top-3 right-3 p-3 text-base" onClick={handleClick}>
      <PopoutIcon />
    </IconButton>
  )
}
