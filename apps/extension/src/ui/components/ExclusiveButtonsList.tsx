import { CheckIcon } from "@talismn/icons"
import { cn } from "@ui/util/cn"

import type { FC, ReactNode } from "react"

type ExclusiveButtonsListProps<T> = {
  options: ExclusiveButtonsListItemProps<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

type ExclusiveButtonsListItemProps<T> = {
  value: T
  label: string
  icon?: ReactNode
}

export const ExclusiveButtonsList = <T extends string | number>({
  options,
  value,
  onChange,
  className,
}: ExclusiveButtonsListProps<T>) => {
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {options.map((option) => (
        <Button
          key={option.value}
          displayName={option.label}
          icon={option.icon}
          selected={option.value === value}
          onClick={() => onChange(option.value)}
        />
      ))}
    </div>
  )
}

const Button: FC<{
  displayName: string
  icon?: ReactNode
  selected: boolean
  onClick: () => void
}> = ({ displayName, icon, selected, onClick }) => {
  return (
    <button
      type="button"
      className={cn(
        "flex h-28 w-full items-center justify-between gap-4 rounded-sm px-6 text-body-secondary sm:px-8",
        "border border-grey-800",
        selected && "bg-grey-900 text-body",
        "stroke-primary hover:border-grey-700 hover:bg-grey-800"
      )}
      onClick={onClick}
    >
      <div className="flex min-w-0 items-center gap-6">
        {icon}
        <div>{displayName}</div>
      </div>
      {!!selected && <CheckIcon className="text-base text-primary sm:text-lg" />}
    </button>
  )
}
