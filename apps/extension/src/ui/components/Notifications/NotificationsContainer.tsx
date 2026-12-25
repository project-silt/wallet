import "react-toastify/dist/ReactToastify.css"

import { cn } from "@ui/util/cn"
import { ToastContainer } from "react-toastify"

export const NotificationsContainer = () => (
  <ToastContainer
    toastClassName="bg-grey-850! rounded! w-82.5 right-12 font-sans! mr-0 mb-4 border border-grey-750"
    className={(toasts) =>
      cn(
        toasts?.defaultClassName,
        "right-0! left-auto! w-auto!",
        toasts?.position?.startsWith("bottom") ? "bottom-8!" : "top-12!"
      )
    }
  />
)
