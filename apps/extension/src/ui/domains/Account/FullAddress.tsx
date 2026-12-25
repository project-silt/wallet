import type { FC } from "react"

/**
 * A whole address where there is little room, such as a tooltip: monospace, and wrapped anywhere
 * so it never runs past its box (4.4.3, the same as siltapp's fix).
 */
export const FullAddress: FC<{ address?: string | null }> = ({ address }) =>
  address ? (
    <span className="font-mono [overflow-wrap:anywhere]" data-testid="full-address">
      {address}
    </span>
  ) : null
