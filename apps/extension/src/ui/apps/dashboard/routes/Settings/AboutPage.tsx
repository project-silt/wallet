import { CodeIcon, ExternalLinkIcon, GitPullRequestIcon, ShieldIcon } from "@talismn/icons"
import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { CtaButton } from "@ui/components/CtaButton"
import { HeaderBlock } from "@ui/components/HeaderBlock"

export const AboutPage = () => (
  <DashboardLayout sidebar="settings">
    <HeaderBlock title="About Silt Wallet" text={`Version ${chrome.runtime.getManifest().version}`} />
    <div className="mt-12 flex flex-col gap-4">
      <CtaButton size="small" subtitle={null} title="Wallet guide" to="https://siltnetwork.org/docs/browser-wallet.html" iconLeft={CodeIcon} iconRight={ExternalLinkIcon} />
      <CtaButton size="small" subtitle={null} title="Release notes" to="https://github.com/project-silt/wallet/releases" iconLeft={GitPullRequestIcon} iconRight={ExternalLinkIcon} />
      <CtaButton size="small" subtitle={null} title="Privacy policy" to="https://github.com/project-silt/wallet/blob/main/PRIVACY.md" iconLeft={ShieldIcon} iconRight={ExternalLinkIcon} />
    </div>
  </DashboardLayout>
)
