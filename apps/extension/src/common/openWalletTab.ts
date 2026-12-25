function waitTabLoaded(tabId: number) {
  return new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timeout)
      chrome.tabs.onUpdated.removeListener(updated)
      resolve()
    }
    const updated = (id: number, change: chrome.tabs.TabChangeInfo) => {
      if (id === tabId && change.status === "complete") finish()
    }
    const timeout = setTimeout(finish, 3000)
    chrome.tabs.onUpdated.addListener(updated)
    // The document can finish loading between create/update and adding the listener.
    void chrome.tabs.get(tabId).then((tab) => {
      if (tab.status === "complete") finish()
    }, finish)
  })
}

async function findWalletTab(baseUrl: string, exactUrl?: string) {
  // An extension can enumerate its own documents without permission to read users’ tab URLs.
  if (chrome.runtime.getContexts) {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.TAB],
      frameIds: [0],
    })
    const context = contexts.find(({ documentUrl }) =>
      exactUrl ? documentUrl === exactUrl : documentUrl?.split("#")[0] === baseUrl
    )
    return context && { id: context.tabId, url: context.documentUrl }
  }
  const tabs = await chrome.tabs.query({ url: baseUrl })
  return exactUrl ? tabs.find((tab) => tab.url === exactUrl) : tabs[0]
}

export async function openWalletTab({
  url,
  baseUrl,
  shouldFocus = true,
  matchExactRoute = false,
}: {
  url: string
  baseUrl: string
  shouldFocus?: boolean
  matchExactRoute?: boolean
}): Promise<chrome.tabs.Tab> {
  const existing = await findWalletTab(baseUrl, matchExactRoute ? url : undefined)
  let tab: chrome.tabs.Tab | undefined
  if (existing?.id !== undefined) {
    try {
      tab = await chrome.tabs.update(existing.id, {
        active: shouldFocus,
        ...(existing.url === url ? {} : { url }),
      })
    } catch (error) {
      // A user may close the wallet after discovery but before activation.
      if (
        await chrome.tabs.get(existing.id).then(
          () => true,
          () => false
        )
      )
        throw error
    }
  }
  if (!tab) {
    // Keep the toolbar popup alive until another caller can discover the newly opened wizard.
    tab = await chrome.tabs.create(matchExactRoute ? { url, active: false } : { url })
    if (matchExactRoute && tab.id !== undefined) {
      if (tab.status !== "complete") await waitTabLoaded(tab.id)
      if (shouldFocus) tab = await chrome.tabs.update(tab.id, { active: true })
    }
  }
  if (shouldFocus && tab.windowId !== undefined) {
    const { focused } = await chrome.windows.get(tab.windowId)
    if (!focused) await chrome.windows.update(tab.windowId, { focused: true })
  }
  if (tab.status === "loading" && tab.id !== undefined) await waitTabLoaded(tab.id)
  return tab
}
