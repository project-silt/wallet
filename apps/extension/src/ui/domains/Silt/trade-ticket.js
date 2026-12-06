// Import only unsigned order terms. Fees, nonce, signing account and actual quote are always selected locally.
export function parseTradeTicket(text, genesis, symbol) {
  if (typeof text !== "string" || text.length > 2048) throw new Error("Choose a Siltapp order ticket under 2 KB.");
  let t;
  try { t = JSON.parse(text); } catch { throw new Error("That file is not a Siltapp JSON order ticket."); }
  if (!t || typeof t !== "object" || Array.isArray(t) ||
      Object.keys(t).sort().join(",") !== "format,genesis,limit,operation,quantity,ticker,version" ||
      t.format !== "silt-trade-ticket" || t.version !== 1 ||
      !["buy","sell","bid","ask"].includes(t.operation)) throw new Error("Unrecognized Siltapp order ticket.");
  if (t.genesis !== genesis) throw new Error("The order belongs to a different network.");
  if (t.ticker !== symbol || !/^[A-Z][A-Z0-9]{1,11}$/.test(symbol) || symbol === "SILT")
    throw new Error("Select the ticket’s subnet market before importing.");
  for (const n of [t.quantity,t.limit]) {
    if (typeof n !== "string" || !/^(0|[1-9][0-9]{0,19})(\.[0-9]{1,9})?$/.test(n) || !/[1-9]/.test(n))
      throw new Error("Invalid quantity or limit price.");
  }
  return t;
}
