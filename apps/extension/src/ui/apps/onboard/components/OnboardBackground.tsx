import { ThemeArtPage, useThemeArt } from "@ui/silt/ThemeArt"
import { useThemeColors } from "@ui/state/theme"
import { type CSSProperties, useMemo } from "react"

import { useOnboard } from "../context"

const backgroundImage = ([first, second, third]: string[]) =>
  [
    "50% 50%, #ffffff22 0%, #ffffff44 100%",
    `0% 80%, ${first} 18%, transparent 100%`,
    `0% 30%, ${third}bb 0%, transparent 100%`,
    `10% 2%, ${second} 18%, transparent 100%`,
    `60% 20%, ${first}ee 18%, transparent 100%`,
    `80% 50%, ${second} 18%, transparent 100%`,
    `50% 100%, ${third}bb 0%, transparent 100%`,
  ]
    .map((gradient) => `radial-gradient(75% 75% at ${gradient})`)
    .join(",")

const BASE_OPACITY = 0.8

const getStageOpacity = (stage: number) => {
  if (stage === 0) return 0.8 // home
  if (stage === 1) return 0.55 // password
  if (stage === 2) return 0.3 // privacy
  return 0 // account creation and success
}

export const OnboardBackground = () => {
  const { stage } = useOnboard()
  const { heroGradient } = useThemeColors()
  const style: CSSProperties = useMemo(
    () => ({
      backgroundImage: backgroundImage(heroGradient),
      // must reach opacity 0 at stage 3 (account creation UI is meant for black bg)
      opacity: BASE_OPACITY * getStageOpacity(stage),
    }),
    [stage, heroGradient]
  )

  const art = useThemeArt()
  const className =
    "fixed top-0 left-0 z-0 h-lvh w-lvw transition-opacity duration-1000 ease-linear"

  // the picture at full strength on the welcome screen, then fading out as the gradient does
  if (art)
    return <ThemeArtPage className={className} style={{ opacity: getStageOpacity(stage) / 0.8 }} />

  return <div className={className} style={style}></div>
}
