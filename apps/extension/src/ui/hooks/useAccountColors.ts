import { useTalismanOrb } from "@talismn/orb"
import { useThemeColors } from "@ui/state/theme"
import { useMemo } from "react"

export const useAccountColors = (address?: string) => {
  const { heroGradient } = useThemeColors()
  const { bgColor1, bgColor2 } = useTalismanOrb(address ?? "")

  return useMemo(
    () => (address ? [bgColor1, bgColor2] : heroGradient) as [string, string],
    [address, bgColor1, bgColor2, heroGradient]
  )
}
