import { HeaderBlock } from "@ui/components/HeaderBlock"

export const SupportOpsPage = () => (
  <main className="mx-auto flex max-w-180 flex-col gap-8 p-12">
    <HeaderBlock title="Silt Wallet Support" />
    <a className="underline" href="https://siltnetwork.org/docs/browser-wallet.html">Wallet guide</a>
    <a className="underline" href={chrome.runtime.getURL("dashboard.html#/settings/accounts")}>Open account settings for encrypted backups</a>
  </main>
)
