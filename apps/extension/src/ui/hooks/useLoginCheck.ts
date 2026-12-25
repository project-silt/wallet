import { bind } from "@react-rxjs/core"
import { isOnboarded$ } from "@ui/state/app"
import { isLoggedIn$ } from "@ui/state/isLoggedIn"
import { combineLatest } from "rxjs"

export const [useLoginCheck] = bind(
  combineLatest({
    isLoggedIn: isLoggedIn$,
    isOnboarded: isOnboarded$,
  })
)
