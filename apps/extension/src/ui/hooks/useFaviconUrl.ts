import { useEffect, useState } from "react"

export const useFaviconUrl = (siteUrl: string) => {
  const [favIconUrl, setFavIconUrl] = useState<string>()

  useEffect(() => {
    const assignIconUrl = async () => {
      try {
        const origin = siteUrl.startsWith("http") ? new URL(siteUrl).origin : siteUrl
        const [tab] = await chrome.tabs.query({ url: `${origin}/*` })
        if (tab?.favIconUrl) setFavIconUrl(tab.favIconUrl)
      } catch {
        // no icon: never ask another service for it, that would tell it which sites are used
      }
    }

    assignIconUrl()
  }, [siteUrl])

  return favIconUrl
}
