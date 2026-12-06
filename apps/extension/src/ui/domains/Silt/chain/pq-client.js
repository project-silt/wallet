export function pinnedRpcClient(workerUrl) {
  let engine
  let activeIdentity
  let sequence = 0
  const pending = new Map()

  function stop(reason) {
    engine?.terminate()
    engine = undefined
    activeIdentity = undefined
    for (const call of pending.values()) {
      clearTimeout(call.timeout)
      call.reject(new Error(reason))
    }
    pending.clear()
  }

  return function publicRpc(profile, body) {
    const identity = profile.endpoint + "\n" + profile.cert
    if (engine && activeIdentity !== identity) stop("Wallet RPC identity changed. Retry the request.")
    if (!engine) {
      activeIdentity = identity
      const worker = new Worker(workerUrl())
      engine = worker
      worker.onerror = () => { if (worker === engine) stop("Wallet TLS engine failed.") }
      worker.onmessageerror = () => { if (worker === engine) stop("Wallet TLS response could not be read.") }
      worker.onmessage = ({ data: { id, bytes, error } }) => {
        const call = pending.get(id)
        if (!call) return
        pending.delete(id)
        clearTimeout(call.timeout)
        if (error) call.reject(new Error(error))
        else call.resolve(new Response(bytes))
      }
    }
    return new Promise((resolve, reject) => {
      const id = ++sequence
      const timeout = setTimeout(() => stop("Authenticated RPC timed out."), 20000)
      pending.set(id, { resolve, reject, timeout })
      engine.postMessage({ id, endpoint: profile.endpoint, cert: profile.cert, body })
    })
  }
}
