import { ArrowUpRightIcon, FolderIcon, KeyIcon } from "@talismn/icons"
import { FadeIn } from "@ui/components/FadeIn"
import { SampleRows } from "@ui/components/SampleRows"
import type { FC, MouseEventHandler, ReactNode } from "react"
import { useTranslation } from "react-i18next"

export const LearnMoreContent: FC<{
  onManageAccountsClick: () => void
  onMnemonicsClick: () => void
}> = ({ onManageAccountsClick, onMnemonicsClick }) => {
  const { t } = useTranslation()

  return (
    <FadeIn className="flex flex-col gap-12 pb-12 text-body-secondary text-sm">
      <LearnMoreSection
        title={t("Folders")}
        subtitle={t("Sort your accounts into folders")}
        button={<LearnMoreButton onClick={onManageAccountsClick} />}
      >
        <SampleRows
          rows={[
            {
              icon: <FolderIcon />,
              title: t("Savings"),
              subtitle: t("{{count}} accounts", { count: 2 }),
            },
            {
              icon: <FolderIcon />,
              title: t("Trading"),
              subtitle: t("{{count}} accounts", { count: 3 }),
            },
          ]}
        />
      </LearnMoreSection>

      <LearnMoreSection
        title={t("More than one wallet")}
        subtitle={t("Keep several sets of recovery words")}
        button={<LearnMoreButton onClick={onMnemonicsClick} />}
      >
        <SampleRows
          rows={[
            {
              icon: <KeyIcon />,
              title: t("My recovery words"),
              subtitle: t("{{count}} accounts", { count: 3 }),
            },
            {
              icon: <KeyIcon />,
              title: t("Cold storage"),
              subtitle: t("{{count}} accounts", { count: 2 }),
            },
          ]}
        />
      </LearnMoreSection>
    </FadeIn>
  )
}

const LearnMoreSection = ({
  title,
  subtitle,
  button,
  children,
}: {
  title?: ReactNode
  subtitle?: ReactNode
  button?: ReactNode
  children?: ReactNode
}) => (
  <div className="flex w-full flex-col items-center gap-8 rounded bg-grey-800 p-8">
    <div className="flex w-full items-center justify-between gap-2">
      <div className="flex flex-col gap-1">
        <div className="font-bold text-white">{title}</div>
        <div className="text-body-secondary text-xs">{subtitle}</div>
      </div>
      {button}
    </div>

    {children}
  </div>
)

const LearnMoreButton = ({
  text,
  icon,
  href,
  onClick,
}: {
  text?: string
  icon?: typeof ArrowUpRightIcon
  href?: string
  onClick?: MouseEventHandler<HTMLButtonElement>
}) => {
  const { t } = useTranslation()

  const className =
    "bg-primary hover:bg-primary/75 focus:bg-primary/75 text-black-primary text-tiny flex items-center gap-1 whitespace-nowrap rounded-sm px-3 py-4"

  const Icon = icon ?? ArrowUpRightIcon

  if (href !== undefined)
    return (
      <a className={className} href={href} target="_blank" rel="noreferrer noopener">
        <span>{text ?? t("Try now")}</span>
        <Icon className="text-sm" />
      </a>
    )

  return (
    <button className={className} type="button" onClick={onClick}>
      <span>{text ?? t("Try now")}</span>
      <Icon className="text-sm" />
    </button>
  )
}
