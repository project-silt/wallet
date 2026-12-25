import type { Token } from "@talismn/chaindata-provider"

export const isTransferableToken = (t: Token) =>
  t.type === "substrate-dtao" ? !!t.isTransferable : true
