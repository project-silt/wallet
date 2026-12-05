import { act, render, waitFor } from "@testing-library/react"
import { notifyCustom } from "@ui/components/Notifications"
import { useState } from "react"
import { createMemoryRouter, RouterProvider, useSearchParams } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { OnboardingToast } from "./OnboardingToast"

vi.mock("@ui/components/Notifications", () => ({ notifyCustom: vi.fn() }))
vi.mock("react-i18next", () => ({
  Trans: () => null,
  useTranslation: () => ({ t: (key: string) => key }),
}))

describe("dashboard onboarding notice", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("keeps the selected account and action when the notice mounts after a click", async () => {
    vi.stubGlobal("chrome", { runtime: { getManifest: () => ({ name: "Silt Wallet" }) } })
    function Portfolio() {
      const [ready, setReady] = useState(false)
      const [params, setParams] = useSearchParams()
      return (
        <>
          <button
            type="button"
            onClick={() => {
              const next = new URLSearchParams(params)
              next.set("account", "selected")
              next.set("silt", "receive")
              setParams(next, { state: { siltNetworkOpen: true } })
            }}
          >
            Receive
          </button>
          <button type="button" onClick={() => setReady(true)}>
            Show notifications
          </button>
          {ready && <OnboardingToast />}
        </>
      )
    }
    const router = createMemoryRouter([{ path: "/portfolio", element: <Portfolio /> }], {
      initialEntries: ["/portfolio?onboarded"],
    })
    const app = render(<RouterProvider router={router} />)
    await act(async () => app.getByText("Receive").click())
    await act(async () => app.getByText("Show notifications").click())
    await waitFor(() => expect(router.state.location.search).toBe("?account=selected&silt=receive"))
    expect(router.state.location.state).toEqual({ siltNetworkOpen: true })
    expect(router.state.historyAction).toBe("REPLACE")
    expect(notifyCustom).toHaveBeenCalledTimes(1)
    expect(notifyCustom).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ position: "bottom-right", closeButton: true, autoClose: 8000 })
    )

    // The previous history entry also contained the flag. Going back must return
    // to the overview without replaying the toast or leaving a duplicate entry.
    await act(() => router.navigate(-1))
    await waitFor(() => expect(router.state.location.search).toBe(""))
    expect(notifyCustom).toHaveBeenCalledTimes(1)
    await act(() => router.navigate(1))
    await waitFor(() => expect(router.state.location.search).toBe("?account=selected&silt=receive"))
  })
})
