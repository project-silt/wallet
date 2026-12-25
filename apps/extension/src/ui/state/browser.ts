import { TEST } from "@common/constants"
import { bind } from "@react-rxjs/core"
import { from } from "rxjs"

import { debugObservable } from "./util/debugObservable"

const getCurrentTab = async () => {
  if (TEST) return null
  const [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return currentTab
}

const [useCurrentTab, _currentTab$] = bind(
  from(getCurrentTab()).pipe(debugObservable("currentTab$"))
)

export { useCurrentTab }
