import { useCurrentTab } from "@ui/state/browser"
import { useMemo } from "react"

/**
 * The website in the browser's current tab. `id` is its origin ("https://siltapp.io"), the key the
 * background keeps connected sites under (4.5.0: it was the host, so no connected site was ever
 * found). Not a website (a new tab, the browser's own pages) or no address: `id` is undefined.
 */
export const siteOf = (url: string | undefined): { id?: string; host?: string } => {
  if (!url) return {}
  try {
    const u = new URL(url)
    if (u.protocol !== "https:" && u.protocol !== "http:") return {}
    return { id: u.origin, host: u.host }
  } catch {
    return {}
  }
}

export const useCurrentSite = () => {
  const tab = useCurrentTab()

  const { favIconUrl, title, id, host, isLoading, url } = useMemo(() => {
    const { favIconUrl, title, url } = tab || {}
    return { ...siteOf(url), title, favIconUrl, isLoading: !tab, url }
  }, [tab])

  return { id, host, url, title, favIconUrl, isLoading }
}
