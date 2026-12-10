// SPDX-License-Identifier: GPL-3.0-or-later
import { loadSiltCore } from "@common/siltCore"
import { useEffect, useState } from "react"
import { useCurrentAccount } from "../hooks"
import { Banner, Card, Copy, QrCode, Row, Screen } from "../ui"

export function Receive() {
  const account = useCurrentAccount()
  const [accountId, setAccountId] = useState<string>()
  useEffect(() => {
    if (!account) return
    loadSiltCore().then((core) =>
      setAccountId(
        `0x${Array.from(core.ss58Decode(account.address), (b) => b.toString(16).padStart(2, "0")).join("")}`
      )
    )
  }, [account])
  if (!account) return null
  const legacy = account.type === "keypair" && account.curve === "silt-legacy-mldsa65"
  return (
    <Screen title="Receive" back="/">
      <Card className="flex flex-col items-center gap-3">
        <QrCode text={account.address} />
        <span className="font-semibold text-sm">{account.name}</span>
        <span className="break-all text-center font-mono text-xs" data-testid="address">
          {account.address}
        </span>
        <Copy text={account.address} label="Copy address" />
      </Card>
      <Card>
        <Row label="Receiving address">Same as above (Silt SS58, prefix 42)</Row>
        <Row label="Account ID">
          <span className="font-mono text-[11px]">{accountId}</span>
        </Row>
        <Row label="Signs with">
          {legacy ? "ML-DSA-65 (legacy Silt v1 key)" : "ML-DSA-65 (Silt v2)"}
        </Row>
      </Card>
      <Banner kind="info">
        This address receives SILT and alpha on any subnet. Send only from Silt; other chains can't
        reach it.
      </Banner>
    </Screen>
  )
}
