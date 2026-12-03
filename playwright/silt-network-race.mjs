import assert from "node:assert/strict"
import { expect } from "@playwright/test"

// Exercise two open wallet tabs while a third changes the real saved network.
// Only the unsigned review borrows a funded test validator's public account read.
// The temporary profile never imports that signer and never submits an extrinsic.
export async function checkNetworkRace({ session, network, account, recipient, changeNetwork }) {
  const oldOrigin = new URL(network.endpoint).origin
  const privateRpc = (url) => url.origin === oldOrigin
  const reader = await session.open("dashboard.html#/portfolio?account=" + recipient)
  const reviewer = await session.open("dashboard.html#/portfolio?account=" + account + "&silt=send")
  const readHeld = Promise.withResolvers(),
    reviewHeld = Promise.withResolvers()
  const release = Promise.withResolvers()
  let pauseRead = true,
    pauseReview = false,
    submitted = 0
  const privateName = /Silt Private Testnet · Finalized/
  const personalName = /Silt Personal Localnet · Finalized/

  try {
    await expect(reader.getByText(privateName)).toBeVisible()
    await expect(reviewer.getByText(privateName)).toBeVisible()
    await reviewer.route(privateRpc, async (route) => {
      const payload = route.request().postDataJSON()
      if (payload.method === "author_submitExtrinsic") {
        submitted++
        await route.abort()
      } else if (
        payload.method === "state_call" &&
        payload.params[0] === "SiltApi_holder_query" &&
        payload.params[1].startsWith("0x01")
      ) {
        const params = [...payload.params]
        params[1] = "0x01" + network.nodes.v1.account
        const response = await fetch(network.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, params }),
        })
        await route.fulfill({ json: await response.json() })
      } else if (
        pauseReview &&
        payload.method === "state_call" &&
        payload.params[0] === "SiltApi_holder_query" &&
        payload.params[1] === "0x00"
      ) {
        pauseReview = false
        const response = await route.fetch()
        reviewHeld.resolve()
        await release.promise
        await route.fulfill({ response })
      } else {
        await route.continue()
      }
    })
    // A control run proves these same unsigned terms would ordinarily yield a review.
    await reviewer.locator("#silt-to").fill(recipient)
    await reviewer.locator("#silt-amount").fill("0.01")
    await reviewer.locator("#silt-review").click()
    await expect(reviewer.locator("#silt-confirm")).toBeVisible()
    await reviewer.getByRole("button", { name: "Back", exact: true }).click()
    pauseReview = true
    await reviewer.locator("#silt-review").click()
    await reader.route(privateRpc, async (route) => {
      if (pauseRead && route.request().postDataJSON().method === "system_chain") {
        pauseRead = false
        const response = await route.fetch()
        readHeld.resolve()
        await release.promise
        await route.fulfill({ response })
      } else await route.continue()
    })
    await reader.reload({ waitUntil: "domcontentloaded" })
    // A condition timeout surfaces regressions without hanging a browser profile.
    let bothHeld = false
    void Promise.all([readHeld.promise, reviewHeld.promise]).then(() => {
      bothHeld = true
    })
    await expect.poll(() => bothHeld, { timeout: 20000 }).toBe(true)
    await changeNetwork("Personal localnet")
    await expect(reader.getByText(personalName)).toBeVisible({ timeout: 4000 })
    await expect(reviewer.getByText(personalName)).toBeVisible({ timeout: 4000 })
    await expect(reviewer.locator("#silt-to")).toHaveValue("")
    // Observe even a transient late paint after releasing the two old RPC responses.
    for (const page of [reader, reviewer])
      await page.evaluate(() => {
        window.siltStalePaint = false
        const monitor = new MutationObserver(() => {
          if (
            document.querySelector("#silt-confirm") ||
            document.body.innerText.includes("Silt Private Testnet · Finalized")
          )
            window.siltStalePaint = true
        })
        monitor.observe(document.body, { subtree: true, characterData: true, childList: true })
      })
    release.resolve()
    for (const page of [reader, reviewer]) {
      await page.waitForLoadState("networkidle")
      await expect(page.getByText(personalName)).toBeVisible()
      assert.equal(await page.evaluate(() => window.siltStalePaint), false)
    }
    await expect(reviewer.locator("#silt-confirm")).toHaveCount(0)
    assert.equal(submitted, 0)
    return {
      pages: 3,
      oldReadHeldAcrossSwitch: true,
      oldFundedReviewHeldAcrossSwitch: true,
      newChainVisibleBeforeRelease: true,
      staleResultAppeared: false,
      submissions: submitted,
    }
  } finally {
    release.resolve()
    await Promise.all([reader.close(), reviewer.close()])
  }
}
