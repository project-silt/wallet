import { FocusTrap } from "@headlessui/react"
import {
  EyeOffIcon, GlobeIcon, KeyIcon, LockIcon, PlusIcon, SendIcon, SettingsIcon, UsersIcon, XIcon,
} from "@talismn/icons"
import { api } from "@ui/api"
import { Drawer } from "@ui/components/Drawer"
import { IconButton } from "@ui/components/IconButton"
import { Nav, NavItem } from "@ui/components/Nav"
import { BuildVersionPill } from "@ui/domains/Build/BuildVersionPill"
import { connectedSnapshot } from "@ui/domains/Silt/ledger.js"
import { createSiltAccount, siltSection, useSiltSelection } from "@ui/domains/Silt/selection"
import { usePopupNavOpenClose } from "@ui/hooks/usePopupNavOpenClose"
import { useEffect, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { useQuickSettingsOpenClose } from "./QuickSettings"

export const NavigationDrawer = () => {
  const { isOpen, close } = usePopupNavOpenClose()
  const { open: openQuickSettings } = useQuickSettingsOpenClose()
  const { selected, classicalAddresses } = useSiltSelection()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const closeButton = useRef<HTMLButtonElement>(null)
  const canSend = selected?.type === "keypair" && !classicalAddresses.has(selected.address)
  const [sending, setSending] = useState<"checking" | "open" | "mining" | "offline">("checking")
  useEffect(() => {
    if (!isOpen || !canSend) return
    let current = true
    const read = async () => {
      try {
        const network = await connectedSnapshot()
        if (current) setSending(!network ? "offline" : network.snap.pos ? "open" : "mining")
      } catch {
        if (current) setSending("offline")
      }
    }
    void read()
    return () => { current = false; setSending("checking") }
  }, [isOpen, canSend])
  const openDashboard = (path: string) => {
    api.dashboardOpen(path)
    window.close()
  }

  return (
    <Drawer className="h-full" containerId="main" anchor="bottom" isOpen={isOpen} onDismiss={close}>
      <FocusTrap
        className="flex h-full w-full flex-col bg-black"
        initialFocus={closeButton}
        role="dialog"
        aria-modal="true"
        aria-label="Wallet menu"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault()
            event.stopPropagation()
            close()
          } else if (event.key === "Tab") {
            // Keep Tab inside the menu even while the surrounding drawer is transitioning.
            const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")
            const first = buttons[0]
            const last = buttons[buttons.length - 1]
            if (event.target === (event.shiftKey ? first : last)) {
              event.preventDefault()
              const next = event.shiftKey ? last : first
              next.focus()
            }
          }
        }}
      >
        <header className="flex h-36 w-full items-center gap-6 border-grey-800 border-b px-12">
          <span className="grow font-bold">Silt Wallet</span>
          <BuildVersionPill className="bg-primary/20 text-primary" />
          <IconButton ref={closeButton} onClick={close} aria-label="Close menu"><XIcon /></IconButton>
        </header>
        <Nav className="w-full grow overflow-y-auto p-4">
          <NavItem icon={<PlusIcon />} onClick={() => { close(); void createSiltAccount() }}>Add Account</NavItem>
          <NavItem icon={<UsersIcon />} onClick={() => { close(); navigate("/manage-accounts", { state: { fromWallet: true } }) }}>Manage Accounts</NavItem>
          {canSend && sending === "open" && <NavItem icon={<SendIcon />} onClick={() => { close(); navigate(siltSection("send", params)) }}>Send Funds</NavItem>}
          {canSend && sending !== "open" && <p className="px-6 py-4 text-sm text-body-secondary" role="status">
            {sending === "mining" ? "Sending opens after the first finalized staking block." :
              sending === "checking" ? "Checking sending availability…" : "Connect a Silt network to check sending availability."}
          </p>}
          <NavItem icon={<GlobeIcon />} onClick={() => { close(); navigate(siltSection("network", params)) }}>Silt Network</NavItem>
          <NavItem icon={<KeyIcon />} onClick={() => openDashboard("/settings/mnemonics")}>Recovery Phrases</NavItem>
          <NavItem icon={<EyeOffIcon />} onClick={() => { close(); openQuickSettings() }}>Quick Settings</NavItem>
          <NavItem icon={<SettingsIcon />} onClick={() => openDashboard("/settings/general")}>All Settings</NavItem>
        </Nav>
        <button type="button" className="flex w-full items-center justify-center gap-4 border-t border-grey-800 p-10"
          onClick={async () => { await api.lock(); window.close() }}>
          <LockIcon /> Lock Wallet
        </button>
      </FocusTrap>
    </Drawer>
  )
}
