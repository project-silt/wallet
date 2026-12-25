const core = await import(
  `${process.env.SILT_CORE_NODE ?? new URL("./.core-node", import.meta.url).pathname}/bittensor_core_wasm.js`
)

import { SiltClient } from "./lib/client.ts"
import * as r from "./lib/reads.ts"

const c = new SiltClient(process.env.EP ?? "ws://127.0.0.1:39944", core as any)
const _j = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? v.toString() : v))
const subs = await r.subnets(c)
for (const _s of subs) {
}
c.close()
