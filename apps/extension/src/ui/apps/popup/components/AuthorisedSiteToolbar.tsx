import { ConnectedAccountsPill } from "@ui/domains/Site/ConnectedAccountsPill"
import { useCurrentSite } from "@ui/hooks/useCurrentSite"

/** 4.5.0: shown whenever the current tab is a website, connected or not (it was connected only). */
export const AuthorisedSiteToolbar = () => {
  const currentSite = useCurrentSite()

  if (!currentSite.id) return null

  return (
    <>
      <div className="absolute top-0 left-0 z-20 flex w-full shrink-0 items-center justify-between gap-4 px-8 pt-8">
        <ConnectedAccountsPill />
      </div>
      {/* Placeholder to reserve scrolling space */}
      <div className="h-[2.25rem] w-full shrink-0"></div>
    </>
  )
}
