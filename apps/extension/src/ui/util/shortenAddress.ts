export const shortenAddress = (address: string, keepStart = 4, keepEnd = 4) => {
  // 5EPaW…kA3Yo in every list (ADDRESS-RULE-DEC17.md); a silt_ address is never shown
  if (/^5[1-9A-HJ-NP-Za-km-z]{46,47}$/.test(address))
    return `${address.substring(0, 5)}…${address.slice(-5)}`
  return `${address.substring(0, keepStart)}…${address.substring(address.length - keepEnd)}`
}
