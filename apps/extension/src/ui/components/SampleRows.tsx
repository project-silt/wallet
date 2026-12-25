import { cn } from "@ui/util/cn"
import type { FC, ReactNode } from "react"

/** A drawing of rows in the theme's own colours, for a page that explains them. */
export const SampleRows: FC<{
  rows: { icon: ReactNode; title: string; subtitle: string }[]
  className?: string
}> = ({ rows, className }) => (
  <div
    aria-hidden
    className={cn("flex w-full flex-col gap-4 rounded-sm bg-black-secondary p-8", className)}
  >
    {rows.map(({ icon, title, subtitle }) => (
      <div key={title} className="flex items-center gap-6 rounded-sm bg-grey-850 px-8 py-6">
        <div className="shrink-0 text-primary text-xl">{icon}</div>
        <div className="flex min-w-0 flex-col gap-1">
          <div className="truncate text-base text-body">{title}</div>
          <div className="truncate text-body-secondary text-sm">{subtitle}</div>
        </div>
      </div>
    ))}
  </div>
)
