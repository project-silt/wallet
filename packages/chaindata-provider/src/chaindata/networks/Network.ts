import type { DotNetwork } from "./DotNetwork"

export type Network = DotNetwork

export type NetworkId = Network["id"]

export type NetworkPlatform = Network["platform"]

export type NetworkList = Record<NetworkId, Network>
