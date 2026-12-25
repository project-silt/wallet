export type BondOption = {
  hotkey: string
  /** the name its owner set on chain, or "" */
  name: string
  /** what it is called: the name, or the short address without one */
  label: string
  /** alpha staked to it on the subnet, in grains */
  totalStaked: bigint
  isSubnetOwner?: boolean
  /** what staking here paid a day at the subnet's last payout, as a share (0.012 = 1.2%) */
  dailyYield?: number
}
