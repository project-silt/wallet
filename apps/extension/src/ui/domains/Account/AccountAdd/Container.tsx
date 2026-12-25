import { EyePlusIcon, FilePlusIcon, PlusIcon } from "@talismn/icons"
import { NetworkLogo } from "@ui/domains/Networks/NetworkLogo"
import { IMPORT_CHOICES, IMPORT_ROUTES } from "@ui/silt/importChoice"
import { BITTENSOR_NETWORK_ID } from "@ui/state/bittensor"
import { cn } from "@ui/util/cn"
import { cloneElement, type ReactElement, type ReactNode, useCallback } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"

import { type MethodType, useAccountCreateContext } from "./context"

const methodButtonsFromMethodType = {
  new: NewAccountMethodButtons,
  import: ImportAccountMethodButtons,
  watched: WatchedAccountMethodButtons,
}

export const AccountCreateContainer = ({ className }: { className?: string }) => {
  const { t } = useTranslation()
  const { methodType } = useAccountCreateContext()
  const MethodButtonsComponent = methodButtonsFromMethodType[methodType] ?? null

  return (
    <div className={cn("justify-left flex flex-col gap-8", className)}>
      <div className="flex overflow-auto" data-testid="container-account-method">
        <MethodTypeTab
          icon={<PlusIcon />}
          title={t("New")}
          subtitle={t("Create a new account")}
          methodType="new"
        />
        <MethodTypeTab
          icon={<FilePlusIcon />}
          title={t("Import")}
          subtitle={t("Import an existing account")}
          methodType="import"
        />
        <MethodTypeTab
          icon={<EyePlusIcon />}
          title={t("Watch")}
          subtitle={t("Add a watched account")}
          methodType="watched"
        />
      </div>
      <div className="-mt-8 grid grid-cols-2 items-start gap-8 rounded rounded-tl-none border border-grey-750 p-10">
        <MethodButtonsComponent />
      </div>
    </div>
  )
}

function MethodTypeTab({
  className,
  icon,
  title,
  subtitle,
  methodType,
}: {
  className?: string
  icon: ReactElement<{ className?: string }>
  title: ReactNode
  subtitle: ReactNode
  methodType: MethodType
}) {
  const { methodType: selectedMethodType, setMethodType } = useAccountCreateContext()
  const isSelected = selectedMethodType === methodType

  return (
    <button
      type="button"
      className={cn(
        "flex items-center justify-start gap-4 rounded-t border border-transparent border-b-0 p-6 opacity-70 lg:grow lg:last-of-type:rounded-br",
        "hover:border-grey-750 hover:bg-grey-750 hover:opacity-100 focus:border-grey-750 focus:bg-grey-750 focus:opacity-100",
        isSelected && "border-grey-750 bg-grey-850 opacity-100",
        className
      )}
      // biome-ignore lint/complexity/noCommaOperator: legacy
      onClick={(e) => (setMethodType(methodType), e.currentTarget.blur())}
    >
      <div className="text-lg text-primary">{cloneElement(icon, { className: "stroke-1" })}</div>
      <div
        className={cn(
          "hidden flex-col items-start justify-start gap-2 lg:flex",
          isSelected && "flex"
        )}
      >
        <div className="font-bold text-base">{title}</div>
        <div className="whitespace-pre text-body-secondary text-xs">{subtitle}</div>
      </div>
    </button>
  )
}

function NewAccountMethodButtons() {
  const { t } = useTranslation()

  return (
    <AccountCreateMethodButton
      title={t("New Silt account")}
      subtitle={t("SILT and subnet tokens")}
      networks={["silt"]}
      to={`/accounts/add/derived`}
    />
  )
}

function ImportAccountMethodButtons() {
  const { t } = useTranslation()

  return (
    <>
      {/* 4.4.3: the two ways in side by side, each saying who it is for */}
      {IMPORT_CHOICES.map(({ kind, title, who }) => (
        <AccountCreateMethodButton
          key={kind}
          title={t(title)}
          subtitle={t(who)}
          networks={["silt"]}
          to={IMPORT_ROUTES[kind]}
          testId={`import-method-${kind}`}
        />
      ))}
    </>
  )
}

function WatchedAccountMethodButtons() {
  const { t } = useTranslation()

  return (
    <AccountCreateMethodButton
      title={t("Watch Silt account")}
      subtitle={t("Any Silt address")}
      networks={["silt"]}
      to={`/accounts/add/watched`}
    />
  )
}

const networkChoices = {
  silt: <NetworkLogo networkId={BITTENSOR_NETWORK_ID} />,
}
function AccountCreateMethodButton({
  title,
  subtitle,
  networks,
  disabled,
  to,
  testId,
}: {
  title: ReactNode
  subtitle: ReactNode
  networks?: Array<"silt">
  disabled?: boolean
  to?: string
  testId?: string
}) {
  const navigate = useNavigate()
  const handleClick = useCallback(() => to !== undefined && navigate(to), [navigate, to])

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={handleClick}
      data-testid={testId}
      className={cn(
        "relative flex flex-col gap-12 rounded bg-white/5 p-10",
        disabled && "text-body-secondary opacity-40",
        !disabled && "cursor-pointer text-body hover:bg-white/10 focus:bg-white/10"
      )}
    >
      <span className="w-full border-grey-800 border-b pb-3 text-start">{title}</span>
      <span className="flex items-center gap-2 pr-8 text-body-secondary text-lg">
        {networks?.map((network, i) => (
          <span key={network} className={cn(i + 1 < networks.length && "-mr-6")}>
            {networkChoices[network]}
          </span>
        ))}
        <span className="text-left text-xs">{subtitle}</span>
      </span>
    </button>
  )
}
