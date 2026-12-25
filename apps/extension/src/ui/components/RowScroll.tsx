import { ChevronDownIcon } from "@talismn/icons"
import { cn } from "@ui/util/cn"
import { type FC, type PropsWithChildren, type RefObject, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

/**
 * What isn't cut in half: whatever is pressed or typed in, and what only makes sense together, such
 * as a label and its value (`data-together`). Any other text ends after a whole line.
 */
const WHOLE = "button, input, svg, img, [data-together]"

const rowsOf = (scrollable: HTMLElement): DOMRect[] => {
  const rows = [...scrollable.querySelectorAll(WHOLE)].map((e) => e.getBoundingClientRect())
  const texts = document.createTreeWalker(scrollable, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  while (texts.nextNode()) {
    const text = texts.currentNode
    if (!text.textContent?.trim() || text.parentElement?.closest(WHOLE)) continue
    range.selectNodeContents(text)
    rows.push(...range.getClientRects())
  }
  return rows
}

/** How much of a part that ends at `bottom` to leave out so that the last thing in it is whole. */
const toLeaveOut = (scrollable: HTMLElement, bottom: number, height: number) => {
  const rows = rowsOf(scrollable).filter((r) => r.height && r.top < bottom)
  let edge = bottom
  for (;;) {
    const cut = rows.filter((r) => r.top < edge - 1 && r.bottom > edge + 1)
    if (!cut.length) break
    edge = Math.min(...cut.map((r) => r.top))
  }
  // end just under the last whole thing: the space after it would look like an empty strip
  const last = Math.max(...rows.filter((r) => r.bottom <= edge + 1).map((r) => r.bottom))
  if (Number.isFinite(last)) edge = Math.min(edge, last + 4)
  // something as tall as the window has to be cut somewhere
  return bottom - edge < height / 2 ? Math.round(bottom - edge) : 0
}

/**
 * Where there is more than fits, the box gets lower, so that it ends after a whole row and what
 * follows comes right below it. Its height doesn't change while scrolling: there a row that would
 * be cut is covered.
 */
export const useWholeRows = (ref: RefObject<HTMLDivElement | null>, enabled = true) => {
  const [state, setState] = useState({ top: false, bottom: false, cover: 0 })

  useEffect(() => {
    const scrollable = ref.current
    const box = scrollable?.parentElement
    if (!enabled || !scrollable || !box) return
    let timer: ReturnType<typeof setTimeout>

    const look = () => {
      const { scrollTop, scrollHeight, clientHeight } = scrollable
      const bottom = scrollHeight - scrollTop > clientHeight + 1
      const cover =
        bottom && scrollTop > 1
          ? toLeaveOut(scrollable, scrollable.getBoundingClientRect().bottom, clientHeight)
          : 0
      const next = { top: scrollTop > 1, bottom, cover }
      setState((was) =>
        was.top === next.top && was.bottom === next.bottom && was.cover === next.cover ? was : next
      )
    }

    /** how high it can be, and how much of that is whole rows when it isn't scrolled */
    const fit = () => {
      // an open list hangs over what is below it: that isn't more to show
      if (scrollable.querySelector("[role=listbox]")) return look()
      const { scrollTop } = scrollable
      // whoever is at the end stays there when the box gets another height
      const isAtEnd =
        scrollTop > 1 && scrollable.scrollHeight - scrollTop <= scrollable.clientHeight + 1
      box.style.maxHeight = ""
      const { clientHeight, scrollHeight } = scrollable
      if (scrollHeight > clientHeight + 1) {
        // rows are measured where they are: not scrolled
        scrollable.scrollTop = 0
        const { bottom } = scrollable.getBoundingClientRect()
        const out = toLeaveOut(scrollable, bottom, clientHeight)
        if (out) box.style.maxHeight = `${clientHeight - out}px`
      }
      const to = isAtEnd ? scrollable.scrollHeight : scrollTop
      if (scrollable.scrollTop !== to) scrollable.scrollTop = to
      look()
    }

    // when it has come to rest: a cover that follows every step would flicker
    const soon = (what: () => void) => () => {
      clearTimeout(timer)
      timer = setTimeout(what, 80)
    }
    const lookSoon = soon(look)

    scrollable.addEventListener("scroll", lookSoon, { passive: true })
    window.addEventListener("resize", fit)
    const resized = new ResizeObserver(fit)
    for (const e of [
      ...scrollable.children,
      // what stands above and below it decides how much is left for it
      ...(box.parentElement?.children ?? []),
    ])
      if (e !== box) resized.observe(e)
    // its own height is set by fit(); this is for when the space around it changes
    if (box.parentElement) resized.observe(box.parentElement)
    const changed = new MutationObserver(fit)
    changed.observe(scrollable, { childList: true, subtree: true, characterData: true })
    // a warning that comes or goes next to it
    if (box.parentElement) changed.observe(box.parentElement, { childList: true })
    fit()

    return () => {
      clearTimeout(timer)
      scrollable.removeEventListener("scroll", lookSoon)
      window.removeEventListener("resize", fit)
      resized.disconnect()
      changed.disconnect()
      box.style.maxHeight = ""
    }
  }, [ref, enabled])

  return state
}

/**
 * The part of a window that scrolls when the window can't grow any further. It is only as high as
 * what is in it and ends after a whole row. An arrow right below it says that there is more.
 */
export const RowScroll: FC<PropsWithChildren<{ className?: string }>> = ({
  className,
  children,
}) => {
  const ref = useRef<HTMLDivElement>(null)
  const { top, bottom, cover } = useWholeRows(ref)
  const { t } = useTranslation()

  return (
    <div className="relative flex min-h-0 w-full flex-col">
      <div
        ref={ref}
        className={cn("min-h-0 w-full grow overflow-y-auto overflow-x-hidden", className)}
        data-testid="row-scroll"
      >
        {children}
      </div>
      {top && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-8 bg-linear-to-b from-black to-transparent" />
      )}
      {bottom && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0" data-testid="more-below">
          <div className="h-3 bg-linear-to-t from-black to-transparent" />
          <div className="bg-black" style={{ height: cover }} />
        </div>
      )}
      {/* in the space every window leaves between this and what follows: it covers no words */}
      {bottom && (
        <button
          type="button"
          aria-label={t("Show more")}
          className="absolute -bottom-8 left-1/2 z-10 flex h-8 w-20 -translate-x-1/2 items-center justify-center text-body-secondary hover:text-body"
          onClick={() =>
            ref.current?.scrollBy({ top: ref.current.clientHeight * 0.8, behavior: "smooth" })
          }
        >
          <ChevronDownIcon className="size-8" />
        </button>
      )}
    </div>
  )
}
