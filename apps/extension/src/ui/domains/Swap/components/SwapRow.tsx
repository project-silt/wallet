import type { FC, ReactNode } from "react"

/** A row of the details card, as Talisman's confirm step lays them out. */
export const SwapRow: FC<{ label: ReactNode; children: ReactNode }> = ({ label, children }) => (
  <div
    className="flex min-h-11 items-center justify-between gap-8 text-body-secondary text-xs"
    data-together
  >
    <div className="shrink-0">{label}</div>
    <div className="min-w-0 text-right [overflow-wrap:anywhere]">{children}</div>
  </div>
)
