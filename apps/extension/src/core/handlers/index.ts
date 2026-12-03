import { PORT_EXTENSION } from "@common/constants"
import { log } from "@common/log"
import { assert } from "@polkadot/util"

import { cleanupEvmErrorMessage, getEvmErrorCause } from "../domains/ethereum/errors"
import type { MessageTypes, TransportRequestMessage } from "../types"
import Extension from "./Extension"
import { extensionStores } from "./stores"

const extension = new Extension(extensionStores)

// dev mode logs shouldn't log content for these messages
const OBFUSCATE_LOG_MESSAGES: MessageTypes[] = [
  "pri(app.authenticate)",
  "pri(app.checkPassword)",
  "pri(app.changePassword)",
  "pri(app.changePassword.subscribe)",
  "pri(accounts.silt.add)",
  "pri(accounts.silt.sign)",
  "pri(accounts.silt.export)",
  "pri(accounts.export)",
  "pri(accounts.export.all)",
  "pri(accounts.export.pk)",
  "pri(accounts.add.derive)",
  "pri(accounts.add.keypair)",
  "pri(accounts.create.json)",
  "pri(accounts.address.lookup)",
  "pri(app.onboardCreatePassword)",
  "pri(mnemonics.setVerifierCertMnemonic)",
  "pri(mnemonics.unlock)",
  "pri(mnemonics.validateMnemonic)",
]
const OBFUSCATED_PAYLOAD = "#OBFUSCATED#"

// ignore the ones that generate too much spam, making it hard to debug other things
const IGNORED_LOG_MESSAGES: MessageTypes[] = [
  "pub(ping)",
  "pri(keepalive)",
  "pri(keepunlocked)",
  "pri(app.analyticsCapture)",
  "pub(talisman.rpc.byGenesisHash.subscribe)",
  "pub(talisman.rpc.byGenesisHash.unsubscribe)",
  "pub(talisman.rpc.byGenesisHash.send)",
]

const PORT_DISCONNECTED_MESSAGES = [
  "Attempting to use a disconnected port object",
  "Attempt to postMessage on disconnected port",
]

const talismanHandler = <TMessageType extends MessageTypes>(
  data: TransportRequestMessage<TMessageType>,
  port: chrome.runtime.Port
): void => {
  const start = performance.now()
  const { id, message, request } = data
  assert(
    port.name === PORT_EXTENSION &&
      port.sender?.id === chrome.runtime.id &&
      port.sender.url?.startsWith(chrome.runtime.getURL("")),
    "Open Silt Wallet to use this action."
  )
  const source = `extension: ${id}: ${message}`
  const shouldLog = !OBFUSCATE_LOG_MESSAGES.includes(message)

  if (!IGNORED_LOG_MESSAGES.includes(message))
    log.debug(`[${port.name} REQ] ${source}`, { request: shouldLog ? request : OBFUSCATED_PAYLOAD })

  const safePostMessage = (port: chrome.runtime.Port | undefined, message: unknown): void => {
    // only send message back to port if it's still connected, unfortunately this check is not reliable in all browsers
    if (!port) return

    try {
      port.postMessage(message)
    } catch (e) {
      if (e instanceof Error && PORT_DISCONNECTED_MESSAGES.includes(e.message)) {
        // this means that the user has done something like close the tab
        port.disconnect()
        return
      }
      throw e
    }
  }

  // handle the request and get a promise as a response
  const promise = extension.handle(id, message, request, port)

  // resolve the promise and send back the response
  promise
    .then((response): void => {
      if (!IGNORED_LOG_MESSAGES.includes(message)) {
        const duration = `${(performance.now() - start).toFixed(2)}ms`
        log.debug(`[${port.name} RES] ${source}`, {
          request: shouldLog ? request : OBFUSCATED_PAYLOAD,
          response: shouldLog ? response : OBFUSCATED_PAYLOAD,
          duration,
        })
      }
      // between the start and the end of the promise, the user may have closed
      // the tab, in which case port will be undefined
      assert(port, "Port has been disconnected")

      safePostMessage(port, { id, response })

      // heap cleanup
      response = null
    })
    .catch((error) => {
      const duration = `${(performance.now() - start).toFixed(2)}ms`
      log.error(`[${port.name} ERR] ${source}:: ${error.message}`, { error, duration })

      if (error instanceof Error && PORT_DISCONNECTED_MESSAGES.includes(error.message)) {
        // this means that the user has done something like close the tab
        port.disconnect()
        return
      }

      if (["pub(eth.request)", "pri(eth.request)"].includes(message)) {
        const evmError = getEvmErrorCause(error)
        safePostMessage(port, {
          id,
          error: cleanupEvmErrorMessage(
            (message === "pri(eth.request)" && evmError.details) ||
              (evmError.shortMessage ?? evmError.message ?? "Unknown error")
          ),
          code: error.code,
          rpcData: evmError.data, // don't use "data" as property name or viem will interpret it differently
          isEthProviderRpcError: true,
        })
      } else {
        safePostMessage(port, { id, error: error.message })
      }
    })
    .finally(() => {
      // heap cleanup
      data.request = null
    })
}

export default talismanHandler
