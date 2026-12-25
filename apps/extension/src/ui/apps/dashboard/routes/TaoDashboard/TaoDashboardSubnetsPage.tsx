import { SearchInput } from "@ui/components/SearchInput"
import { TaoDashboardPeriodTabs } from "@ui/domains/TaoDashboard/shared/TaoDashboardPeriodTabs"
import type { TimePeriod } from "@ui/domains/TaoDashboard/shared/types"
import { TaoDashboardHeader } from "@ui/domains/TaoDashboard/subnets/TaoDashboardHeader"
import {
  TaoDashboardSubnetsTable,
  TaoDashboardSubnetsTableHeader,
} from "@ui/domains/TaoDashboard/subnets/TaoDashboardSubnetsTable"
import { type RefObject, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

export const TaoDashboardSubnetsPage = () => {
  const { t } = useTranslation()
  const [search, setSearch] = useState("")
  const [period, setPeriod] = useState<TimePeriod>("1w")
  // the header stays on top while the page scrolls down, and moves sideways with the table
  const head = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const follow =
    (from: RefObject<HTMLDivElement | null>, to: RefObject<HTMLDivElement | null>) => () => {
      if (from.current && to.current && to.current.scrollLeft !== from.current.scrollLeft)
        to.current.scrollLeft = from.current.scrollLeft
    }

  return (
    <div className="@container/subnets flex w-full flex-col">
      <TaoDashboardHeader />

      <div className="sticky top-0 z-10 flex flex-col gap-6 bg-black-primary pt-6">
        <div className="flex w-full flex-wrap items-center justify-between gap-4 overflow-hidden">
          <div>
            <SearchInput
              containerClassName="h-[2.25rem] rounded-sm border px-4! bg-field! ring-transparent focus-within:border-grey-700 border-field [&>svg]:size-8"
              className="text-sm"
              placeholder={t("Search subnet")}
              onChange={setSearch}
              initialValue={search}
            />
          </div>
          <div className="flex items-center gap-4">
            <TaoDashboardPeriodTabs
              selected={period}
              onSelect={setPeriod}
              className="h-[2.25rem] shrink-0 gap-2 rounded-sm p-2 [&>button]:size-[2.25rem]"
            />
          </div>
        </div>

        <div className="overflow-hidden rounded-t-lg bg-black-secondary">
          <TaoDashboardSubnetsTableHeader
            period={period}
            scrollRef={head}
            onScroll={follow(head, body)}
          />
        </div>
      </div>

      <TaoDashboardSubnetsTable
        search={search}
        period={period}
        hideHeader
        scrollRef={body}
        onScroll={follow(body, head)}
      />
    </div>
  )
}
