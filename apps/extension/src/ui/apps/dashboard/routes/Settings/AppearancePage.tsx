// SPDX-License-Identifier: GPL-3.0-or-later
import { THEMES, type Theme } from "@core/domains/app/theme"
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { ExclusiveButtonsList } from "@ui/components/ExclusiveButtonsList"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { Spacer } from "@ui/components/Spacer"
import { THEME_ART } from "@ui/silt/ThemeArt"
import { useSetting } from "@ui/state/settings"
import { useTheme } from "@ui/state/theme"
import themes from "@ui/theme/themes.json"
import type { FC } from "react"
import { useTranslation } from "react-i18next"

/** The theme's own colours: its page with a card, a line of text, a button and the two prices. */
const Preview: FC<{ theme: Theme }> = ({ theme }) => {
  const { bg, card, border, fg, primary, up, down } = themes[theme].dark
  return (
    <span
      aria-hidden
      className="flex h-20 w-28 shrink-0 items-center justify-center rounded-sm border"
      style={{ background: bg, borderColor: border }}
      data-testid="theme-preview"
    >
      <span
        className="flex h-12 w-20 flex-col justify-between rounded-xs p-2"
        style={{ background: card }}
      >
        <span className="h-2 w-10 rounded-full" style={{ background: fg }} />
        <span className="flex items-center gap-2">
          <span className="h-3 w-8 rounded-full" style={{ background: primary }} />
          <span className="size-3 rounded-full" style={{ background: up }} />
          <span className="size-3 rounded-full" style={{ background: down }} />
        </span>
      </span>
    </span>
  )
}

const OPTIONS = THEMES.map((value) => ({
  value,
  label: themes[value].name,
  icon: <Preview theme={value} />,
}))

/** The balance card both ways, in the current theme. */
const CardPreview: FC<{ theme: Theme; art: boolean }> = ({ theme, art }) => {
  const { card, border, fg } = themes[theme].dark
  const [first, second] = themes[theme].heroGradient
  return (
    <span
      aria-hidden
      className="relative flex h-20 w-28 shrink-0 items-start overflow-hidden rounded-sm border p-2"
      style={{
        background: art ? card : `linear-gradient(135deg, ${first}55, ${second}55), ${card}`,
        borderColor: border,
      }}
      data-testid="theme-art-preview"
    >
      {art && (
        <img
          src={THEME_ART[theme]}
          alt=""
          className="absolute inset-0 size-full object-cover"
          style={{ objectPosition: "100% 40%" }}
        />
      )}
      <span className="relative h-2 w-10 rounded-full" style={{ background: fg }} />
    </span>
  )
}

const Content = () => {
  const { t } = useTranslation()
  const theme = useTheme()
  const [, setTheme] = useSetting("theme")
  const [themeArt, setThemeArt] = useSetting("themeArt")

  const artOptions = [
    { value: "art", label: t("Artwork"), icon: <CardPreview theme={theme} art /> },
    {
      value: "gradient",
      label: t("Gradient only"),
      icon: <CardPreview theme={theme} art={false} />,
    },
  ]

  return (
    <>
      <HeaderBlock title={t("Appearance")} text={t("Choose the colours of Silt Wallet")} />
      <Spacer large />
      <ExclusiveButtonsList options={OPTIONS} value={theme} onChange={setTheme} />
      <Spacer large />
      <HeaderBlock
        title={t("Balance card")}
        text={t("The theme's picture behind your balance and on the welcome screen")}
      />
      <Spacer />
      <ExclusiveButtonsList
        options={artOptions}
        value={themeArt === false ? "gradient" : "art"}
        onChange={(value) => setThemeArt(value === "art")}
      />
    </>
  )
}

export const AppearancePage = () => (
  <DashboardLayout sidebar="settings">
    <Content />
  </DashboardLayout>
)
