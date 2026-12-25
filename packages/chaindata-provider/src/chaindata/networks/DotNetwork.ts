import z from "zod/v4"

import { HexStringSchema } from "../shared"
import { NetworkBaseSchema } from "./NetworkBase"

export const DotNetworkTopologySchema = z.strictObject({ type: z.literal("standalone") })

export const DotNetworkSchema = NetworkBaseSchema.extend({
  genesisHash: HexStringSchema,
  platform: z.literal("polkadot"),
  prefix: z.number(),
  rpcs: z.array(z.url({ protocol: /^wss?$/ })),
  topology: DotNetworkTopologySchema,
})

export type DotNetwork = z.infer<typeof DotNetworkSchema>

export type DotNetworkId = DotNetwork["id"]

export type DotNetworkList = Record<DotNetworkId, DotNetwork>
