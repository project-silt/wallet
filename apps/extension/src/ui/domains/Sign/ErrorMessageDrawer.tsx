/** biome-ignore-all lint/a11y/useAnchorContent: legacy */

import { XCircleIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import { Drawer } from "@ui/components/Drawer"
import { type FC, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"

export const ErrorMessageDrawer: FC<{
  message: string | undefined
  containerId: string | undefined
  onDismiss: () => void
}> = ({ message, containerId, onDismiss }) => {
  const { t } = useTranslation()

  // keep message in memory to prevent flickering on slide out
  const [content, setContent] = useState<string>()

  useEffect(() => {
    if (message) setContent(message)
  }, [message])

  return (
    <Drawer
      anchor="bottom"
      isOpen={!!content && message === content}
      containerId={containerId}
      onDismiss={onDismiss}
    >
      <div className="flex w-full flex-col items-center gap-4 rounded-t-xl bg-grey-800 p-12">
        <XCircleIcon className={"text-[1.875rem] text-alert-error"} />
        <p className="mt-4 text-body-secondary">{wrapStrong(content)}</p>
        <Button className="mt-8 w-full" primary onClick={onDismiss}>
          {t("Close")}
        </Button>
      </div>
    </Drawer>
  )
}

const wrapStrong = (text?: string) => {
  if (!text) return text

  const splitter = /(<strong>[^<]*?<\/strong>)/g
  const extractor = /^<strong>([^<]*?)<\/strong>$/g

  return text.split(splitter).map((str, i) => {
    const match = extractor.exec(str)
    return match ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: legacy
      <strong key={i} className="p-0 font-bold text-body capitalize">
        {match[1]}
      </strong>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: legacy
      <span key={i}>{str}</span>
    )
  })
}
