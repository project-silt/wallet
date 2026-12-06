// Packaged extension worker. Only the TLS client can deliver an RPC response.
importScripts("wasm_exec.js")
const ready = new Promise(resolve => { self.siltTLSReady = resolve })
let startup
let identity
self.onmessage = async ({ data }) => {
  const { id, endpoint, cert, body } = data
  try {
    if (identity && (identity.endpoint !== endpoint || identity.cert !== cert))
      throw new Error("TLS worker identity changed.")
    identity ??= { endpoint, cert }
    startup ??= (async () => {
      const go = new Go()
      const { instance } = await WebAssembly.instantiateStreaming(fetch("client.wasm"), go.importObject)
      const stopped = go.run(instance).then(() => { throw new Error("Wallet TLS engine stopped") })
      await Promise.race([ready, stopped])
      const error = self.siltInitTLS(endpoint, cert)
      if (error) throw new Error(error)
    })()
    await startup
    self.siltRequestTLS(body, (error, bytes) => self.postMessage({ id, error, bytes }, bytes ? [bytes.buffer] : []))
  } catch (error) { self.postMessage({ id, error: String(error) }) }
}
