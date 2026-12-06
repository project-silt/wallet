importScripts("wasm_exec.js")
const ready = new Promise(resolve => { self.siltSCPReady = resolve })
const go = new Go()
const startup = WebAssembly.instantiateStreaming(fetch("scp.wasm"), go.importObject).then(({instance}) =>
  Promise.race([ready, go.run(instance).then(() => { throw new Error("SCP verifier stopped") })]))
self.onmessage = async ({data}) => {
  try {
    await startup
    const error = self.siltTrustSCP(data.trust, data.genesis) ||
      self.siltCheckHeader(data.header, data.parent, data.height, data.hash) ||
      (data.certificate === null ? null : self.siltVerifySCP(data.height, data.hash, data.certificate))
    self.postMessage({id:data.id,error})
  } catch (e) { self.postMessage({id:data.id,error:String(e)}) }
}
