// Exercise the installed dashboard. The fixture reads finalized state independently.
import assert from "node:assert/strict"
import { expect } from "@playwright/test"

export async function checkPortfolio(page, fixture, address, password) {
  await fixture.request("fund", address)
  const receipts = []
  const read = () => fixture.request("portfolio", address)
  let last = await read()
  const initialNonce = last.nonce

  async function submit(area, ticker, op, fields, verify) {
    await page.locator(`#silt-${area}`).click()
    await page.locator("#silt-ticker").selectOption(ticker)
    await page.locator("#silt-operation").selectOption(op)
    for (const [name, value] of Object.entries(fields)) await page.locator(`#silt-${name}`).fill(value)
    if (op === "cancelOrder") await page.locator("#silt-order-id").selectOption({ index: 1 })
    await page.locator("#silt-review").click()
    const confirmation = page.locator("#silt-confirm")
    await expect(confirmation).toBeVisible()
    await page.locator("#silt-password").fill(password)
    await confirmation.click()
    const wanted = last.nonce + 1
    await expect.poll(async () => (await read()).nonce, { timeout: 60000 }).toBe(wanted)
    const current = await read()
    try {
      verify(current, last)
    } catch (error) {
      throw new Error(`Unexpected finalized state for ${op}: ${JSON.stringify({ before: last, after: current })}`, { cause: error })
    }
    receipts.push({ operation: op, height: current.height, nonce: current.nonce })
    last = current
    await expect(page.locator("#silt-receipt")).toContainText("Transaction finalized", { timeout: 45000 })
  }

  await submit("stake", "SILT", "nominate", { amount: "0.02" }, s => assert.equal(s.nominated, 20_000_000))
  await submit("plans", "GAMMA", "configure", { percent: "10", cap: "0.01", price: "0.2" },
    s => assert.equal(s.planBps, 1000))
  await submit("plans", "GAMMA", "cancel", {}, s => assert.equal(s.planBps, 0))
  await submit("stake", "SILT", "unbond", { amount: "0.02" }, s => assert.equal(s.nominated, 0))

  await submit("stake", "GAMMA", "delegate", { amount: "0.02" }, (s, before) => {
    assert.equal(s.alpha, before.alpha - 20_000_000)
    assert.equal(s.alphaDeposited - before.alphaDeposited, 20_000_000)
    // Whole-grain redemption floors this share of the validator's backing.
    assert.ok(s.alphaStake >= 19_999_999)
  })
  await submit("stake", "GAMMA", "undelegate", { amount: "all" }, (s, before) => {
    assert.equal(s.alphaStake, 0)
    assert.ok(s.alphaWithdrawn - before.alphaWithdrawn >= before.alphaStake)
    assert.equal(s.alpha - before.alpha, s.alphaWithdrawn - before.alphaWithdrawn)
  })
  await submit("markets", "GAMMA", "ask", { amount: "0.01", price: "0.2" }, (s, before) => {
    assert.equal(s.openOrders, 1)
    assert.equal(s.alpha, before.alpha - 10_000_000)
  })
  await submit("markets", "GAMMA", "cancelOrder", {}, (s, before) => {
    assert.equal(s.openOrders, 0)
    assert.equal(s.alpha, before.alpha + 10_000_000)
  })
  await fixture.request("ask", address)
  await submit("markets", "GAMMA", "buy", { amount: "0.01" }, (s, before) =>
    assert.equal(s.alpha, before.alpha + 10_000_000))
  await submit("markets", "GAMMA", "bid", { amount: "0.01", price: "0.09" }, s => assert.equal(s.openOrders, 1))
  await submit("markets", "GAMMA", "cancelOrder", {}, s => assert.equal(s.openOrders, 0))
  await page.locator("#silt-rewards").click()
  await expect(page.locator("#silt-ticker")).toBeVisible()
  await expect(page.getByText("Miner emissions", { exact: true })).toBeVisible()
  await expect(page.getByText("Task bounties", { exact: true })).toBeVisible()
  await expect(page.locator("#silt-error")).toHaveCount(0)
  return { finalizedOperations: last.nonce - initialNonce, receipts,
    endingAlphaStake: last.alphaStake, endingNomination: last.nominated, endingOpenOrders: last.openOrders }
}
