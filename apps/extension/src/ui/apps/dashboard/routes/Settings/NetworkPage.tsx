import { DashboardLayout } from "@ui/apps/dashboard/layout"
import { Button } from "@ui/components/Button"
import { Dropdown } from "@ui/components/Dropdown"
import { FormFieldContainer } from "@ui/components/FormFieldContainer"
import { FormFieldInputText } from "@ui/components/FormFieldInputText"
import { HeaderBlock } from "@ui/components/HeaderBlock"
import { notify } from "@ui/components/Notifications"
import { Spacer } from "@ui/components/Spacer"
import { SignAlertMessage } from "@ui/domains/Sign/SignAlertMessage"
import {
  readGenesis,
  useChainInfo,
  useConnection,
  useNetwork,
  useNetworkChoice,
  useShownBlock,
  useStorage,
} from "@ui/silt/hooks"
import {
  CONNECTING,
  CUSTOM_KEY,
  choosePreset,
  mainnetLive,
  NETWORK_KEY,
  type Network,
  readCustomNode,
  writeNetwork,
} from "@ui/silt/settings"
import { type FC, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

const CUSTOM_KEYS = [CUSTOM_KEY, NETWORK_KEY] as const

type NetworkOption = { id: Network["id"]; label: string }

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

const FullHash: FC<{ label: string; hash: string }> = ({ label, hash }) => (
  <div className="flex flex-col gap-2 text-sm">
    <span className="text-body-secondary">{label}</span>
    <span className="break-all font-mono text-body" data-testid="genesis-hash">
      {hash}
    </span>
  </div>
)

const EMPTY_CUSTOM: Network = {
  id: "custom",
  name: "Custom node",
  endpoint: "",
  genesis: null,
  explorer: "https://siltapp.io",
}

/** The built-in networks' details, shown read-only. */
const BuiltInNode: FC<{ network: Network }> = ({ network }) => {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col" data-testid="node-readonly">
      <FormFieldContainer label={t("Node address")}>
        <FormFieldInputText small readOnly disabled value={network.endpoint} />
      </FormFieldContainer>
      <FormFieldContainer label={t("Genesis hash")}>
        <FormFieldInputText small readOnly disabled value={network.genesis ?? ""} placeholder="—" />
      </FormFieldContainer>
      <FormFieldContainer label={t("Explorer")}>
        <FormFieldInputText small readOnly disabled value={network.explorer} />
      </FormFieldContainer>
    </div>
  )
}

/** For people who run their own node. A node is only used on a chain they confirmed (SD-6). */
const CustomNodeForm: FC<{ saved: Network | undefined; inUse: boolean }> = ({ saved, inUse }) => {
  const { t } = useTranslation()
  const [edit, setEdit] = useState<Network>()
  const [error, setError] = useState<string>()
  /** the chain the node says it is on, for the user to confirm */
  const [found, setFound] = useState<string>()
  const [isReading, setIsReading] = useState(false)

  const draft = edit ?? saved ?? EMPTY_CUSTOM
  const set = (change: Partial<Network>) => {
    setError(undefined)
    setFound(undefined)
    setEdit({ ...draft, indexer: undefined, ...change, id: "custom", name: "Custom node" })
  }

  const handleSave = async () => {
    setError(undefined)
    setIsReading(true)
    try {
      const genesis = draft.genesis ?? found
      if (!genesis) return setFound(await readGenesis(draft.endpoint))
      await writeNetwork({ ...draft, genesis })
      setEdit(undefined)
      setFound(undefined)
      notify({ type: "success", title: t("Network saved"), subtitle: draft.endpoint })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setIsReading(false)
    }
  }

  return (
    <div className="flex flex-col" data-testid="node-form">
      <FormFieldContainer label={t("Node address")}>
        <FormFieldInputText
          small
          value={draft.endpoint}
          placeholder="wss://…"
          onChange={(e) => set({ endpoint: e.target.value })}
        />
      </FormFieldContainer>
      <FormFieldContainer label={t("Expected genesis hash")} noErrorRow>
        <FormFieldInputText
          small
          value={draft.genesis ?? ""}
          placeholder="0x…"
          onChange={(e) => set({ genesis: e.target.value.trim() || null })}
        />
      </FormFieldContainer>
      <p className="mt-4 mb-8 text-body-secondary text-xs">
        {t(
          "The wallet refuses a node on any other chain. Leave empty to see which chain the node is on."
        )}
      </p>
      <FormFieldContainer label={t("Explorer")}>
        <FormFieldInputText
          small
          value={draft.explorer}
          onChange={(e) => set({ explorer: e.target.value.trim() })}
        />
      </FormFieldContainer>
      {error && (
        <SignAlertMessage type="error" className="mb-8" textClassName="text-base">
          {error}
        </SignAlertMessage>
      )}
      {found && (
        <SignAlertMessage className="mb-8" textClassName="text-base">
          <div className="flex flex-col gap-4">
            <FullHash label={t("This node is on the chain with this genesis hash")} hash={found} />
            <div>{t("Save it only if this is the chain you expect.")}</div>
          </div>
        </SignAlertMessage>
      )}
      <Button
        primary
        // a saved node not in use can be used again as it is; one saved without a chain confirmed
        disabled={!draft.endpoint || (!edit && inUse && !!saved?.genesis)}
        processing={isReading}
        onClick={handleSave}
      >
        {found ? t("Confirm and save") : inUse || edit ? t("Save network") : t("Use this node")}
      </Button>
    </div>
  )
}

/** What the wallet is connected to now. */
const ConnectedInfo = () => {
  const { t } = useTranslation()
  const choice = useNetworkChoice()
  const info = useChainInfo()
  // chain height + SiltHeightOffset, as people see it everywhere (BH-5)
  const best = useShownBlock(info.data?.best)
  const connection = useConnection()
  const accepted = mainnetLive(choice?.accepted)
  return (
    <div className="mt-16 flex flex-col gap-8" data-testid="network-status">
      {connection.state === "connected" && info.data ? (
        <>
          <div className="flex flex-col gap-2 text-sm">
            <span className="text-body-secondary">{t("Connected")}</span>
            <span className="text-body">
              {t("Runtime {{spec}}, block {{block}}", {
                spec: info.data.spec,
                block: best?.toLocaleString("en-US") ?? "…",
              })}
            </span>
          </div>
          <FullHash label={t("Genesis hash")} hash={info.data.genesis} />
        </>
      ) : (
        <div className="text-body-secondary text-sm">{t(CONNECTING)}</div>
      )}
      {accepted && accepted !== info.data?.genesis && (
        <FullHash label={t("Mainnet's genesis hash")} hash={accepted} />
      )}
      {accepted && (
        <p className="text-body-secondary text-xs">
          {t(
            "The wallet accepts only the genesis hash signed with the Silt release key. You can compare it with the one on siltnetwork.org."
          )}
        </p>
      )}
    </div>
  )
}

/**
 * Which chain the wallet uses. The built-in ones are shown read-only; only "Custom node" can be
 * edited, and it stays saved when another network is chosen.
 */
const NetworkForm = () => {
  const { t } = useTranslation()
  const network = useNetwork()
  const choice = useNetworkChoice()
  const saved = useStorage(CUSTOM_KEYS, readCustomNode)
  /** "Custom node" chosen in the list, but no node saved yet */
  const [customOpen, setCustomOpen] = useState(false)

  const options = useMemo<NetworkOption[]>(
    () => [
      { id: "mainnet", label: t("Silt mainnet") },
      { id: "testnet", label: t("Silt testnet") },
      { id: "local", label: t("Local node") },
      { id: "custom", label: t("Custom node") },
    ],
    [t]
  )

  if (!network || !choice) return null

  const inUse = choice.stored?.id ?? "mainnet"
  const shown = customOpen ? "custom" : inUse

  const handleChange = (option: NetworkOption | null) => {
    if (!option) return
    const { id } = option
    setCustomOpen(false)
    if (id === "custom") {
      // a saved node is used again as it was; with none, the form opens and nothing changes yet
      if (saved?.genesis) return writeNetwork(saved).catch((e) => fail(e))
      return setCustomOpen(true)
    }
    choosePreset(id).catch((e) => fail(e))
  }
  const fail = (e: unknown) =>
    notify({ type: "error", title: t("Network not changed"), subtitle: errorText(e) })

  return (
    <div className="flex flex-col">
      <div data-testid="network-select">
        <Dropdown
          label={t("Chain")}
          items={options}
          propertyKey="id"
          propertyLabel="label"
          value={options.find((o) => o.id === shown)}
          onChange={handleChange}
        />
      </div>
      <Spacer small />
      {shown === "custom" ? (
        <CustomNodeForm saved={saved} inUse={inUse === "custom"} />
      ) : (
        <BuiltInNode network={network} />
      )}
      <ConnectedInfo />
    </div>
  )
}

const Content = () => {
  const { t } = useTranslation()

  return (
    <>
      <HeaderBlock title={t("Network")} text={t("Choose the chain your wallet uses")} />
      <Spacer large />
      <NetworkForm />
    </>
  )
}

export const NetworkPage = () => (
  <DashboardLayout sidebar="settings">
    <Content />
  </DashboardLayout>
)
