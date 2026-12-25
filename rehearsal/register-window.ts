// The registration review's window (RG-1), on the testnet without registering: the page is told
// that a registration is allowed now. Nothing is signed. Checks that the whole button and the reason
// it stops are in view, that no row is cut, and that a network change leaves the values as they were.
//
//   CHROMIUM=… EP=wss://… SILT_CORE_NODE=dir KEEP=private-dir EXT=dir SHOTS=dir node register-window.ts
import type { Locator } from "../node_modules/playwright-core/index.mjs"
import { makeAccount } from "./account42.ts"
import { client } from "./devtx.ts"
import { openRegisterSubnet, openWallet } from "./wallet.ts"

const wallet = await openWallet("register-window")
const { ctx, url, shot, check, finish } = wallet
ctx.setDefaultTimeout(30_000)
const { tab } = await makeAccount(wallet, "Subnet owner")
const API = "SubnetRegistrationRuntimeApi_get_next_network_registration_block"

const inView = (l: Locator) =>
  l.evaluate((e: any) => {
    const r = e.getBoundingClientRect()
    const at = (y: number) => (globalThis as any).document.elementFromPoint(r.x + r.width / 2, y)
    return [r.top + 2, r.bottom - 2].every((y) => e.contains(at(y)) || at(y)?.contains(e))
  })
for (const [width, height] of [
  [1440, 900],
  [1280, 800],
  [900, 700],
  [1280, 600],
  [720, 450], // 200% zoom
]) {
  const name = `${width}x${height}`
  const page = await ctx.newPage()
  await page.routeWebSocket(/^wss:\/\/testnet-rpc\./, (ws) => {
    const server = ws.connectToServer()
    const real = ws.url().includes("another")
    ws.onMessage((m) => {
      const { id, method, params } = JSON.parse(String(m))
      // "allowed from block 0", only on the first network
      if (!real && method === "state_call" && params[0] === API)
        ws.send(JSON.stringify({ jsonrpc: "2.0", id, result: "0x0000000000000000" }))
      else server.send(m)
    })
  })
  await page.setViewportSize({ width, height })
  await page.goto(url("dashboard.html#/bittensor/subnets"))
  await page.waitForTimeout(5000)
  await openRegisterSubnet(page, url)
  await page.getByText("Price now").waitFor()
  await page.waitForTimeout(1500)
  await shot(page, `${name}-1-form`)
  await page.getByRole("button", { name: "Review", exact: true, disabled: false }).click()
  const details = page.getByTestId("review-details")
  await details.getByText("now", { exact: true }).waitFor()
  await page.waitForTimeout(2500)
  await page.mouse.move(2, 2)
  await shot(page, `${name}-2-review`)
  const register = page.locator("button", { hasText: /^Register$/ }).last()
  check(`${name}: the whole Register button is in view`, await inView(register))
  const command = page.getByTestId("subnet-start-notice")
  const text = async () => `${await details.innerText()} | ${await command.innerText()}`
  const said = await text()
  await tab.evaluate(
    (genesis) =>
      (globalThis as any).chrome.storage.local.set({
        siltNetwork: {
          id: "custom",
          name: "Another network",
          endpoint: "wss://testnet-rpc.siltnetwork.org/?another",
          genesis,
        },
      }),
    await client.genesisHash()
  )
  await page.waitForTimeout(7000)
  await shot(page, `${name}-3-network-changed`)
  const why = page.getByText(/moved to another network since this was prepared/).last()
  check(`${name}: the reason it stops is in view`, (await why.count()) > 0 && (await inView(why)))
  const now = await text()
  check(`${name}: the review keeps its values`, now === said, now.replace(/\n+/g, " | "))
  check(
    `${name}: and can't be signed`,
    (await page.locator("button:not([disabled])", { hasText: /^Register$/ }).count()) === 0
  )
  await page.close()
  await tab.evaluate(() => (globalThis as any).chrome.storage.local.remove("siltNetwork"))
  await tab.waitForTimeout(1500)
}
const failed = await finish()
client.close()
process.exit(failed ? 1 : 0)
