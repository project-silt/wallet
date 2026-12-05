// Reproduces intermittent history and chain conditions using a disposable watched
// account. The caller supplies an onboarded extension profile. All reads are local fixtures.
import assert from "node:assert/strict"
import { expect } from "@playwright/test"
import { decodeAddress, encodeAddress } from "@polkadot/util-crypto"

export async function checkHistoryStates(context, origin, address) {
  const genesis = "0x3ba972a4c718bbd1ee2fbd3470232011ded4b5b9fbc484777b23b0c534ac3b0b"
  const account = "0x" + Buffer.from(decodeAddress(address)).toString("hex")
  const other = "0x" + "22".repeat(32)
  const hash = n => "0x" + n.toString(16).padStart(64, "0")
  const result = (id, h, from, to, failed = false) => ({
    txId: hash(id), extrinsicHash: hash(id + 20), height: h, account: from, action: "transfer",
    success: !failed, error: failed ? "Insufficient balance" : null,
    status: h > 90 ? "provisional" : "finalized", feeGrains: "1000000",
    transfers: failed ? [] : [{ from, to, amountGrains: "1000000000", asset: "SILT" }],
  })
  const page = await context.newPage()
  const prefs = await context.newPage()
  let scenario = "normal"
  let addressReads = 0
  try {
    await page.route("https://rpc.siltnetwork.org/", route => route.abort("internetdisconnected"))
    await page.route("https://rpc.siltnetwork.org/history/v1/accounts/**", route => {
      const request = route.request()
      const url = new URL(request.url())
      assert.equal(request.method(), "GET")
      assert.equal(url.pathname, "/history/v1/accounts/" + account)
      addressReads++
      if (scenario === "offline") return route.fulfill({ status: 503, json: {} })
      const older = url.searchParams.get("cursor")
      if (older && scenario === "reorg") return route.fulfill({ status: 409, json: {} })
      return route.fulfill({ json: {
        genesis: scenario === "mismatch" ? hash(0) : genesis, account,
        asOfHeight: 100, indexedHeight: 101, stale: true,
        activity: scenario === "empty" ? [] : older === "p3" ? [result(4, 66, other, account)] : older ? [result(3, 83, account, account)] :
          [result(1, 97, other, account), result(2, 87, account, other, true)],
        nextCursor: scenario === "empty" ? null : !older ? "p2" : older === "p2" ? "p3" : null,
      } })
    })
    await prefs.goto(origin + "/dashboard.html#/settings/general")
    const privacy = prefs.getByRole("checkbox", { name: "Blur balances" })
    if (await privacy.isChecked()) await privacy.press("Space")
    await page.goto(origin + "/dashboard.html#/portfolio/tokens?account=" + address)
    await page.locator("#silt-activity").click()
    const panel = page.locator("#silt-history")
    const rows = panel.locator("li")
    await expect(rows).toHaveCount(2)
    await expect(rows.first()).toContainText("Received · 1 SILT")
    await expect(rows.first()).toContainText("Mined · Block 97")
    await expect(panel).toContainText("Index update delayed")
    await expect(page.getByText("Could not load balances from Silt mainnet.")).toBeVisible()
    await rows.first().locator("summary").click()
    await expect(rows.first().getByText(encodeAddress(other, 42), { exact: true })).toBeVisible()
    await rows.nth(1).locator("summary").click()
    await expect(rows.nth(1)).toContainText("Failed · Finalized")
    await expect(rows.nth(1).getByText("Insufficient balance")).toBeVisible()
    await expect(rows.nth(1).getByText("0.001 SILT", { exact: true })).toBeVisible()
    await privacy.press("Space")
    await expect(rows.first()).toContainText("Received · •••• SILT")
    await expect(rows.nth(1).getByText("•••• SILT", { exact: true })).toBeVisible()

    const older = panel.getByRole("button", { name: "Older transactions" })
    const back = panel.getByRole("button", { name: "Back to latest" })
    await older.click()
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText("Transfer to self")
    scenario = "offline"
    await older.click()
    await expect(panel).toContainText("transaction index is unavailable")
    scenario = "normal"
    await panel.getByRole("button", {name:"Retry history"}).click()
    await expect(rows.first()).toContainText("Block 66")
    await panel.getByRole("button", {name:"Previous page"}).click()
    await expect(rows.first()).toContainText("Block 83")
    await back.click()
    await expect(rows).toHaveCount(2)
    scenario = "reorg"
    await older.click()
    await expect(panel).toContainText("The chain changed.")
    await expect(panel.getByRole("button", {name:"Retry history"})).toHaveCount(0)
    await expect(rows).toHaveCount(0)
    await back.click()
    await expect(rows).toHaveCount(2)
    scenario = "mismatch"
    await panel.getByRole("button", { name: "Refresh history" }).click()
    await expect(panel).toContainText("different network or account")
    await expect(rows).toHaveCount(0)
    scenario = "offline"
    await panel.getByRole("button", { name: "Retry history" }).click()
    await expect(panel).toContainText("transaction index is unavailable")
    scenario = "empty"
    await panel.getByRole("button", { name: "Retry history" }).click()
    await expect(panel).toContainText("No transactions for this account in the indexed history.")
    await expect(older).toHaveCount(0)
    assert.ok(addressReads >= 8)
    console.log("PASS history with balance RPC offline, delayed index, receiver, failed sender, self-transfer, masking, pagination, reorg, pin rejection, retry and empty state")
  } finally {
    await page.close()
    await prefs.close()
  }
}
