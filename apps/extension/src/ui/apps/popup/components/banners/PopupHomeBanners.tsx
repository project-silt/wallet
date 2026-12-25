import { LostAccountsNotice } from "@ui/domains/Account/EarlierAccountNotice"
import { ImportedEmptyHint } from "@ui/domains/Account/ImportedEmptyHint"
import { GetStarted, useShowGetStarted } from "@ui/domains/Portfolio/GetStarted/GetStarted"
import { MainnetNotice, useIsMainnetNews } from "@ui/domains/Silt/MainnetNotice"
import { useAccounts } from "@ui/state/accounts"

import { BackupReminderBanner, useBackupBanner } from "./BackupReminderBanner"

/** One notice at a time, the one that matters most, and any account that can't be used. */
export const PopupHomeBanners = () => (
  <>
    <LostAccountsNotice />
    <ImportedEmptyHint />
    <HomeBanner />
  </>
)

const HomeBanner = () => {
  const hasAccounts = !!useAccounts("owned").length
  const isWatching = !!useAccounts("watched").length
  const isNews = useIsMainnetNews()
  const { show: showBackup } = useBackupBanner()
  const showGetStarted = useShowGetStarted()

  // a wallet that only watches opens on what it watches; + still adds an account (Lee, 4.4)
  if (!hasAccounts) return isWatching ? null : <GetStarted />
  if (isNews) return <MainnetNotice />
  if (showBackup) return <BackupReminderBanner />
  if (showGetStarted) return <GetStarted />
  return <MainnetNotice />
}
