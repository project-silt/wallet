import { alice, client, devSend } from "./devtx.ts"
import { placeOffer } from "./lib/calls.ts"

const G = 1_000_000_000n
for (const [n, d, amt] of [
  [2, 5, 2n * G],
  [21, 50, (3n * G) / 2n],
  [11, 25, G],
] as const)
  await devSend(
    alice,
    placeOffer({ netuid: 2, side: "Buy", amount: amt, price: { n, d }, rest: true })
  )
await devSend(
  alice,
  placeOffer({
    netuid: 2,
    side: "Buy",
    amount: G / 10n,
    price: { n: 1, d: 2 },
    stakeTo: null,
    rest: true,
  })
)
for (const [n, d, amt] of [
  [11, 20, G / 10n],
  [3, 5, G / 12n],
] as const)
  await devSend(
    alice,
    placeOffer({ netuid: 2, side: "Sell", amount: amt, price: { n, d }, rest: true })
  )
client.close()
