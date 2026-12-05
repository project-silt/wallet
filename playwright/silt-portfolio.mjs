// Exercise the installed dashboard. The fixture reads finalized state independently.
import assert from "node:assert/strict"
import { expect } from "@playwright/test"
import { decodeAddress } from "@polkadot/util-crypto"

export async function checkPortfolio(page, fixture, address, password) {
  await fixture.request("fund", address)
  const receipts = []
  const read = () => fixture.request("portfolio", address)
  let last = await read()
  const initialNonce = last.nonce
  const canSetPayee = fixture.config.specVersion >= 34
  async function rewardDestination(block) {
    const { endpoint } = fixture.config
    assert.equal(new URL(endpoint).hostname, "127.0.0.1")
    const account = Buffer.from(decodeAddress(address)).toString("hex")
    const result = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "state_call",
        params: ["SiltApi_holder_query", "0x65" + account, block] }),
    })
    const reply = await result.json()
    assert.ok(result.ok && !reply.error)
    assert.ok(["0x6500", "0x6501"].includes(reply.result), "Unexpected staking reward destination")
    return reply.result === "0x6501" ? "Staked" : "Free"
  }

  async function submit(area, ticker, op, fields, verify, destination) {
    await page.locator(`#silt-${area}`).click()
    await page.locator("#silt-ticker").selectOption(ticker)
    await page.locator("#silt-operation").selectOption(op)
    const payee = page.locator("#silt-reward-destination")
    if (destination) await payee.selectOption(destination)
    else if (!canSetPayee && op === "nominate") await expect(payee).toHaveCount(0)
    for (const [name, value] of Object.entries(fields)) await page.locator(`#silt-${name}`).fill(value)
    if (op === "cancelOrder") await page.locator("#silt-order-id").selectOption({ index: 1 })
    await page.locator("#silt-review").click()
    const confirmation = page.locator("#silt-confirm")
    await expect(confirmation).toBeVisible()
    if (destination) await expect(page.getByText(destination === "Staked"
      ? "Automatically add to my stake" : "Keep in free balance", { exact: true })).toBeVisible()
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
    if (destination) assert.equal(await rewardDestination(current.block), destination)
    receipts.push({ operation: op, height: current.height, nonce: current.nonce,
      ...(destination ? { destination, block: current.block } : {}) })
    last = current
    await expect(page.locator("#silt-receipt")).toContainText("Transaction finalized", { timeout: 45000 })
  }

  if (canSetPayee) {
    assert.equal(await rewardDestination(last.block), "Free")
    await submit("stake", "SILT", "nominate", { amount: "0.02" },
      s => assert.ok(s.nominated >= 20_000_000), "Staked")
    await submit("stake", "SILT", "setPayee", {},
      s => assert.ok(s.nominated >= 20_000_000), "Free")
    await page.reload()
    await expect(page.locator("dt").filter({hasText:"Staking rewards"}).locator("..")).toContainText("Free balance")
  } else {
    await submit("stake", "SILT", "nominate", { amount: "0.02" }, s => assert.equal(s.nominated, 20_000_000))
  }
  // Automatic restaking can increase the nomination before the Free setting finalizes.
  const nominatedSilt = (last.nominated / 1_000_000_000).toFixed(9)
  await submit("plans", "GAMMA", "configure", { percent: "10", cap: "0.01", price: "0.2" },
    s => assert.equal(s.planBps, 1000))
  await submit("plans", "GAMMA", "cancel", {}, s => assert.equal(s.planBps, 0))
  await submit("stake", "SILT", "unbond", { amount: nominatedSilt }, s => assert.equal(s.nominated, 0))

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
