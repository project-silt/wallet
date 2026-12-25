import { cn } from "@ui/util/cn"
import { provideContext } from "@ui/util/provideContext"
import { forwardRef, type RefObject, useEffect, useMemo, useRef, useState } from "react"
import { useWholeRows } from "./RowScroll"

type ScrollContainerProps = {
  className?: string
  children?: React.ReactNode
  innerClassName?: string
  /** only as high as what is in it; where there is more below, end after a whole row */
  wholeRows?: boolean
}

// optional forwardRef to handle scroll to top controlled by parent
export const ScrollContainer = forwardRef<HTMLDivElement, ScrollContainerProps>(
  ({ className, children, innerClassName = "scrollable-children", wholeRows }, forwardedRef) => {
    const localRef = useRef<HTMLDivElement>(null)
    const ref = useMemo(
      () => (forwardedRef || localRef) as RefObject<HTMLDivElement>,
      [forwardedRef]
    )
    const [more, setMore] = useState({ top: false, bottom: false })

    const { cover } = useWholeRows(ref, !!wholeRows)

    useEffect(() => {
      const scrollable = ref.current
      if (!scrollable) return

      const handleDetectScroll = () => {
        // tolerance avoids false positives from sub-pixel rounding
        const tolerance = 1
        const bottom =
          scrollable.scrollHeight - scrollable.scrollTop > scrollable.clientHeight + tolerance
        setMore({
          top: scrollable.scrollTop > tolerance,
          bottom,
        })
      }

      scrollable.addEventListener("scroll", handleDetectScroll)
      window.addEventListener("resize", handleDetectScroll)

      // observe content size changes (async rendering, list updates)
      const resizeObserver = new ResizeObserver(handleDetectScroll)
      resizeObserver.observe(scrollable)
      for (const child of scrollable.children) resizeObserver.observe(child)

      handleDetectScroll()

      return () => {
        scrollable.removeEventListener("scroll", handleDetectScroll)
        window.removeEventListener("resize", handleDetectScroll)
        resizeObserver.disconnect()
      }
    }, [ref])

    if (typeof forwardedRef === "function")
      throw new Error("forwardRef as function is not supported")

    return (
      <div
        className={cn(
          "relative z-0 overflow-hidden",
          wholeRows && "flex flex-col",
          more.top && "more-top",
          more.bottom && "more-bottom",
          className
        )}
      >
        <div
          ref={ref}
          className={cn(
            "no-scrollbar w-full overflow-y-auto overflow-x-hidden",
            wholeRows ? "min-h-0 grow" : "h-full",
            innerClassName
          )}
        >
          <ScrollContainerProvider container={{ ref }}>{children}</ScrollContainerProvider>
        </div>
        <div
          className={cn(
            "pointer-events-none absolute top-0 left-0 h-12 w-full bg-linear-to-b from-black to-transparent",
            more.top ? "opacity-100" : "opacity-0"
          )}
        ></div>
        <div
          className={cn(
            "pointer-events-none absolute bottom-0 left-0 w-full",
            more.bottom ? "opacity-100" : "opacity-0"
          )}
        >
          <div
            className={cn("bg-linear-to-t from-black to-transparent", wholeRows ? "h-3" : "h-12")}
          />
          <div className="bg-black" style={{ height: cover }} />
        </div>
      </div>
    )
  }
)
ScrollContainer.displayName = "ScrollContainer"

type ScrollContainerProviderProps = {
  // wrap ref in an object so its triggers a re-render when the object changes
  container: {
    ref: RefObject<HTMLDivElement>
  }
}

const useScrollContainerProvider = ({ container }: ScrollContainerProviderProps) => {
  return container
}

const [ScrollContainerProvider, useScrollContainer] = provideContext(useScrollContainerProvider)

// this hook will provite a way for its children to access the ref of the scrollable element
// mainly useful when using a virtualizer or other scroll related libraries
export { useScrollContainer }
