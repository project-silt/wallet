// SPDX-License-Identifier: GPL-3.0-or-later
// Address book: named Silt addresses to send to. Stored as keyring "contact" entries, which hold
// no key and never appear as the wallet's own accounts.
import { loadSiltCore } from "@common/siltCore"
import type { Account } from "@talismn/keyring"
import { useState } from "react"
import { api } from "../../api"
import { useAccounts } from "../hooks"
import {
  Banner,
  Button,
  Card,
  Copy,
  Empty,
  errorText,
  Field,
  Identicon,
  Input,
  Screen,
} from "../ui"

export const useContacts = () => (useAccounts() ?? []).filter((a) => a.type === "contact")

/** Throws a plain message unless `address` is a Silt SS58 address. */
export async function checkAddress(address: string) {
  try {
    ;(await loadSiltCore()).ss58Decode(address.trim())
  } catch {
    throw new Error("That is not a Silt address.")
  }
}

export async function saveContact(address: string, name: string) {
  await checkAddress(address)
  if (!name.trim()) throw new Error("Enter a name")
  await api.accountAddExternal({ type: "contact", address: address.trim(), name: name.trim() })
}

function ContactRow({ contact }: { contact: Account }) {
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="flex items-center gap-3 py-2">
      <Identicon address={contact.address} size={28} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold text-sm">{contact.name}</span>
        <span className="truncate font-mono text-[11px] text-sub">{contact.address}</span>
      </div>
      <Copy text={contact.address} />
      {confirm ? (
        <button
          type="button"
          className="text-red-500 text-xs"
          onClick={() => api.accountForget(contact.address)}
        >
          Delete
        </button>
      ) : (
        <button type="button" className="text-sub text-xs" onClick={() => setConfirm(true)}>
          ✕
        </button>
      )}
    </div>
  )
}

export function AddressBook() {
  const contacts = useContacts()
  const [name, setName] = useState("")
  const [address, setAddress] = useState("")
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  return (
    <Screen title="Address book" back="/settings">
      {contacts.length ? (
        <Card className="flex flex-col divide-y divide-quiet">
          {contacts.map((c) => (
            <ContactRow key={c.address} contact={c} />
          ))}
        </Card>
      ) : (
        <Empty>No saved addresses yet.</Empty>
      )}
      <Card className="flex flex-col gap-2">
        <h2 className="font-semibold text-sm">Add an address</h2>
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Alice" />
        </Field>
        <Field label="Silt address">
          <Input
            value={address}
            onChange={(e) => setAddress(e.target.value.trim())}
            placeholder="5…"
            className="font-mono"
          />
        </Field>
        {error && <Banner kind="error">{error}</Banner>}
        <Button
          disabled={busy || !name.trim() || !address}
          onClick={async () => {
            setBusy(true)
            setError(undefined)
            try {
              await saveContact(address, name)
              setName("")
              setAddress("")
            } catch (e) {
              setError(errorText(e))
            } finally {
              setBusy(false)
            }
          }}
        >
          Save
        </Button>
      </Card>
    </Screen>
  )
}
