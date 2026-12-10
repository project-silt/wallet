// SPDX-License-Identifier: GPL-3.0-or-later
import { Card, Row, Screen } from "../ui"

const TALISMAN_COMMIT = "125ff52b45a3be8d57707cf7980b4ac8f08866f5"

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a className="text-accent hover:underline" href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
)

export function About() {
  return (
    <Screen title="About" back="/settings">
      <Card className="flex flex-col items-center gap-2 text-center">
        <img src="/silt.svg" alt="" className="h-12 w-12" />
        <h2 className="font-semibold text-base">Silt Wallet</h2>
        <span className="text-sub text-xs">
          Version {process.env.VERSION} · Silt v2 · ML-DSA-65
        </span>
      </Card>
      <Card className="flex flex-col gap-2 text-sm leading-relaxed">
        <h2 className="font-semibold">Built on Talisman</h2>
        <p>
          Silt Wallet is based on{" "}
          <A href={`https://github.com/TalismanSociety/talisman/tree/${TALISMAN_COMMIT}`}>
            Talisman Wallet v3.7.1
          </A>{" "}
          (commit <span className="font-mono text-xs">{TALISMAN_COMMIT.slice(0, 8)}</span>, 30 June
          2026), the last Talisman release under the GNU GPL v3. Thank you to the Talisman team.
        </p>
        <p className="text-sub">
          We kept Talisman's extension shell, encrypted vault and password handling, and removed
          every other chain, NFTs, swaps and price feeds. Silt accounts, signing, staking, the order
          book and auto-buy are new.
        </p>
      </Card>
      <Card className="flex flex-col gap-1 text-sm">
        <h2 className="mb-1 font-semibold">Licence</h2>
        <p className="leading-relaxed">
          Silt Wallet is free software: you can redistribute and change it under the terms of the{" "}
          <A href="https://www.gnu.org/licenses/gpl-3.0.html">
            GNU General Public License v3.0 or later
          </A>
          . It comes with no warranty.
        </p>
        <Row label="Source">
          <A href="https://github.com/project-silt/wallet">github.com/project-silt/wallet</A>
        </Row>
        <Row label="Talisman">GPL-3.0-or-later</Row>
        <Row label="bittensor-core (wasm)">Apache-2.0</Row>
        <Row label="@noble/post-quantum">MIT</Row>
        <Row label="Order book design">Credits Stellar</Row>
        <Row label="Inter font">SIL OFL 1.1</Row>
      </Card>
    </Screen>
  )
}
