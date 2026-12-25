// Since launch a new wallet accepts mainnet a second or two after it first opens, and every open
// page then starts over on the accepted chain. A script is faster than a person: it waits for that
// before working on a page, or the page can start over under it.
import type { Page } from "../node_modules/playwright-core/index.mjs"

export async function untilMainnetAccepted(page: Page, seconds = 90) {
  for (let i = 0; i < seconds; i++) {
    const got = await page.evaluate(
      async () => !!(await chrome.storage.local.get("siltMainnet")).siltMainnet
    )
    if (got) {
      // the open pages start over once it is stored
      await page.waitForTimeout(2000)
      return true
    }
    await page.waitForTimeout(1000)
  }
  return false
}
