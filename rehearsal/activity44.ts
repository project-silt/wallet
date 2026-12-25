// 4.4: Activity shows the account's full history from siltapp's indexer, merged with the wallet's
// own log. Headless; sends nothing. A new throwaway wallet on the testnet; the indexer's answer for
// its account is replaced by recorded testnet rows (plus a staking reward and a failed send), and
// two entries are put in the wallet's own log: one still pending, one the indexer also has.
//
//   CHROMIUM=… EXT=<built chrome-mv3> SHOTS=dir node activity44.ts
import { readFileSync } from "node:fs"
import { openWallet, startNew } from "./wallet.ts"

const TESTNET = "0x7e6233535948db78e956e2ff6954a51198e17a98a03eed03629d764c7962a534"
/** a public testnet address, only shown */
const SENDER = "5H2jfM6FRDHtmeg9k8mpztp66AFTwhuGrArKdQPEe2o3Vxy6"
const recorded = JSON.parse(
  readFileSync(
    new URL("../apps/extension/src/ui/silt/fixtures/indexer-activity.json", import.meta.url),
    "utf8"
  )
)
const now = Date.now()
const hashOf = (n: number) => `0x${String(n).padStart(64, "0")}`
// the recorded rows, moved to the last hour so the list reads as recent
const rows = [
  {
    hash: hashOf(1),
    block: 1,
    time: now - 60_000,
    kind: "Staking reward",
    summary: "",
    fee: null,
    failed: false,
    change: [{ asset: "SILT", amount: "120000000" }],
  },
  {
    hash: hashOf(2),
    block: 1,
    time: now - 50_000,
    kind: "Staking reward",
    summary: "",
    fee: null,
    failed: false,
    change: [{ asset: "SILT", amount: "30000000" }],
  },
  {
    hash: hashOf(3),
    block: 1,
    time: now - 70_000,
    kind: "Transfer",
    summary: "",
    fee: "332353",
    failed: true,
    change: null,
  },
  // the first Received row names its sender, as the indexer's from field does (W4, 07c6d03)
  ...recorded.map((r: any, i: number) => ({
    ...r,
    time: now - 120_000 - i * 60_000,
    ...(i === 0 && r.kind === "Received" && { from: SENDER }),
  })),
].sort((a, b) => b.time - a.time)
const sentHash = recorded.find((r: any) => r.kind === "Transfer").hash

const { ctx, tab, url, shot, check, finish } = await openWallet("activity44")
ctx.setDefaultTimeout(30_000)
await ctx.grantPermissions(["clipboard-read", "clipboard-write"])
const asked: string[] = []
await ctx.route(/\/market\/v1\/activity\//, (route) => {
  asked.push(route.request().url())
  return route.fulfill({
    status: 200,
    contentType: "application/json",
    headers: { "access-control-allow-origin": "*" },
    body: JSON.stringify(rows),
  })
})

await startNew(tab, url)
await tab.goto(url("popup.html#/portfolio"))
await tab.getByText("My account").first().waitFor()
const own: string = await tab.evaluate(async () => {
  const all = JSON.stringify(await (globalThis as any).chrome.storage.local.get(null))
  return all.match(/"(5[1-9A-HJ-NP-Za-km-z]{47})"/)?.[1] ?? ""
})
check("the new account's address", own.startsWith("5"), own)
await tab.evaluate(
  async ([own, genesis, sentHash, now]) => {
    const chrome = (globalThis as any).chrome
    const testnet = {
      id: "testnet",
      name: "Silt testnet",
      endpoint: "wss://testnet-rpc.siltnetwork.org",
      genesis,
      indexer: "https://testnet.siltapp.io/market",
      explorer: "https://testnet.siltapp.io",
    }
    await chrome.storage.local.set({
      siltNetwork: testnet,
      siltActivity: {
        [own]: [
          {
            hash: `0x${"ab".repeat(32)}`,
            genesis,
            title: `Send 0.5 SILT to ${own}`,
            status: "pending",
            transfer: { value: "500000000", to: own },
            at: now,
          },
          {
            hash: sentHash,
            genesis,
            title: `Send 1.7 SILT to ${own}`,
            status: "in-block",
            transfer: { value: "1700000000", to: own },
            at: now - 400_000,
          },
        ],
      },
    })
  },
  [own, TESTNET, sentHash, now] as const
)

for (const [name, path, width, height] of [
  ["dashboard", "dashboard.html#/tx-history", 1280, 900],
  ["popup", "popup.html#/tx-history", 400, 600],
] as const) {
  const page = await ctx.newPage()
  await page.setViewportSize({ width, height })
  await page.goto(url(path))
  await page.getByText("Staking reward").first().waitFor({ timeout: 60_000 })
  await page.waitForTimeout(1500)
  await shot(page, `activity-${name}`)
  const text = await page.locator("body").innerText()
  for (const want of [
    "Submitting",
    "Received",
    "Swap",
    "Staking reward",
    "Failed",
    "Sent subnet tokens",
    // one number format, as siltapp: 2 decimals, staking rewards 4 (Lee, Dec 15)
    "+0.1500 SILT",
    "+1.59 SILT",
    "−0.40 SILT",
    "+15.34 SN8",
  ])
    check(`${name}: shows ${want}`, text.includes(want))
  // the wallet's own sends are titled with the 5… address they paid (Lee, Dec 17: 5… only);
  // nothing else in a row may show an address
  const short = `${own.slice(0, 5)}…${own.slice(-5)}`
  check(
    `${name}: the wallet's own sends name the 5… address`,
    text.includes(`Send SILT to ${short}`)
  )
  const rest = text.replaceAll(`Send SILT to ${short}`, "")
  check(`${name}: no summary text`, !/(5[A-Za-z0-9]{4}…[A-Za-z0-9]{5}|silt_)/.test(rest))
  // the send the indexer has is one entry, with the wallet's own title
  const rowsShown = await page.getByTestId("tx-history-row-transaction").count()
  check(`${name}: rows`, rowsShown >= 10, String(rowsShown))
  // the title leaves the amount to the right-hand column (Lee, 4.4)
  check(
    `${name}: titles without the amount`,
    text.includes("Send SILT to") && !/Send \d/.test(text),
    text.match(/Send \d[^\n]*/)?.[0]
  )
  if (name === "dashboard") {
    await page
      .getByTestId("tx-history-row-transaction")
      .filter({ hasText: "Send SILT to" })
      .filter({ hasText: "1.70" })
      .first()
      .click()
    await page.getByText("Transaction details").waitFor()
    await page.waitForTimeout(800)
    await shot(page, "activity-details-send")
    const details = await page.locator("body").innerText()
    check("details: amounts and recipient", details.includes("Amounts") && details.includes("To"))
    check("details: fee", details.includes("Fee"))
    // W7: an address read from the indexer is never one click from a copy (address poisoning)
    await page.reload()
    await page.getByText("Staking reward").first().waitFor({ timeout: 60_000 })
    await page.getByText("+1.59 SILT").first().click()
    await page.getByText("Transaction details").waitFor()
    await page.waitForTimeout(800)
    const from = page.getByTestId("tx-address").filter({ hasText: SENDER.slice(0, 5) })
    check("details: the sender is shown", (await from.count()) === 1)
    const opened = ctx.waitForEvent("page", { timeout: 5000 }).catch(() => null)
    const before = await page.evaluate(async () => {
      await navigator.clipboard.writeText("marker")
      return navigator.clipboard.readText()
    })
    await from.click({ force: true })
    const tabOpened = await opened
    const after = await page.evaluate(() => navigator.clipboard.readText().catch(() => "unread"))
    check(
      "details: the indexer's sender has no copy, only the explorer",
      before === "marker" &&
        after === "marker" &&
        ((await from.isDisabled()) || !!tabOpened) &&
        (!tabOpened ||
          (tabOpened.url().startsWith("https://testnet.siltapp.io") &&
            tabOpened.url().includes(SENDER))),
      `${tabOpened?.url() ?? "no tab"}; clipboard ${before === after ? "unchanged" : "changed"}`
    )
    await shot(page, "activity-details-received")
    await tabOpened?.close()
  }
  await page.close()
}
check(
  "the indexer was asked for the account, on the testnet",
  asked.some((u) => u === `https://testnet.siltapp.io/market/v1/activity/${own}`),
  asked[0]
)
process.exit((await finish()) ? 1 : 0)
