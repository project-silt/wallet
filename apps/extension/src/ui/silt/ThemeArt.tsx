// SPDX-License-Identifier: GPL-3.0-or-later
// Each theme's picture (siltapp/design/directions/hero, dark versions: the wallet has no light mode).
// The pictures are files in the package; nothing is loaded from the internet.
import type { Theme } from "@core/domains/app/theme"
import { useSettingValue } from "@ui/state/settings"
import { useTheme } from "@ui/state/theme"
import estuary from "@ui/theme/hero/estuary.svg?url"
import lagoon from "@ui/theme/hero/lagoon.svg?url"
import opal from "@ui/theme/hero/opal.svg?url"
import { cn } from "@ui/util/cn"
import type { CSSProperties, FC } from "react"

export const THEME_ART: Record<Theme, string> = { estuary, opal, lagoon }

/** Settings → Appearance: "Artwork" (the default) or "Gradient only". */
export const useThemeArt = () => useSettingValue("themeArt") !== false

/**
 * The picture fades in from the left, so the balance on top of it stays on the plain card colour.
 * Where the picture sits in each theme: the part that reads in a short, wide card.
 */
const CARD: Record<Theme, CSSProperties> = {
  estuary: { objectPosition: "100% 40%" },
  opal: { objectPosition: "100% 45%" },
  lagoon: { objectPosition: "100% 35%" },
}
const FADE = "linear-gradient(to right, transparent 0%, transparent 22%, black 62%)"

export const ThemeArtCard: FC<{ className?: string }> = ({ className }) => {
  const theme = useTheme()
  return (
    <img
      src={THEME_ART[theme]}
      alt=""
      aria-hidden
      draggable={false}
      decoding="async"
      data-testid="theme-art"
      data-theme-art={theme}
      className={cn("pointer-events-none select-none object-cover", className)}
      style={{ ...CARD[theme], maskImage: FADE, WebkitMaskImage: FADE }}
    />
  )
}

/** The welcome screen: the whole page, darkened in the middle where the words are. */
export const ThemeArtPage: FC<{ className?: string; style?: CSSProperties }> = ({
  className,
  style,
}) => {
  const theme = useTheme()
  return (
    <div className={cn("pointer-events-none select-none", className)} style={style}>
      <img
        src={THEME_ART[theme]}
        alt=""
        aria-hidden
        draggable={false}
        decoding="async"
        data-testid="theme-art"
        data-theme-art={theme}
        className="size-full object-cover"
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(70% 72% at 50% 50%, var(--color-black) 40%, color-mix(in srgb, var(--color-black) 60%, transparent) 78%, transparent 100%)",
        }}
      />
    </div>
  )
}
