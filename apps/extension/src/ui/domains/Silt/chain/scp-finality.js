// The certificate commits to the SCALE header, including its state and extrinsics roots.
import {compactToU8a, u8aToHex} from "@polkadot/util"

import {scpTrustId} from "./private-profile.js"

const engine = "0x53534350"
const terminalHeight = 400000
const hex32 = /^0x[0-9a-f]{64}$/
function check(ok, reason) { if (!ok) throw new Error(reason) }

function encodeHeader(header, height) {
  const {parentHash, stateRoot, extrinsicsRoot, digest} = header
  check([parentHash,stateRoot,extrinsicsRoot].every(h => hex32.test(h)) &&
    Number.parseInt(header.number,16) === height && Array.isArray(digest?.logs) &&
    digest.logs.every(item => /^0x(?:[0-9a-f]{2})+$/.test(item)), "Invalid SCP header.")
  const compact = n => u8aToHex(compactToU8a(n)).slice(2)
  return parentHash.slice(2) + compact(height) + stateRoot.slice(2) + extrinsicsRoot.slice(2) +
    compact(digest.logs.length) + digest.logs.map(log => log.slice(2)).join("")
}

function certificateFrom(block) {
  const matches = (block?.justifications || []).filter(([id]) =>
    (typeof id === "string" ? id : u8aToHex(Uint8Array.from(id))) === engine)
  check(matches.length === 1, "Missing unique SCP finality certificate.")
  const value = matches[0][1]
  let bytes
  if (typeof value === "string") {
    check(/^0x(?:[0-9a-f]{2})+$/.test(value) && value.length <= 2097154, "Invalid SCP certificate encoding.")
    bytes = Uint8Array.from(value.slice(2).match(/../g), x => parseInt(x,16))
  } else {
    check(Array.isArray(value) && value.length <= 1048576 && value.every(n => Number.isInteger(n) && n >= 0 && n <= 255), "Invalid SCP certificate bytes.")
    bytes = Uint8Array.from(value)
  }
  return new TextDecoder("utf-8",{fatal:true}).decode(bytes)
}

let worker, serial=0
const waiting = new Map()
function verify(fields) {
  if (!worker) {
    worker = new Worker(chrome.runtime.getURL("silt-pq/scp-worker.js"))
    worker.onmessage = ({data}) => {
      const pending = waiting.get(data.id)
      if (pending) { waiting.delete(data.id); pending(data.error) }
    }
    worker.onerror = () => {
      for (const finish of waiting.values()) finish("SCP verifier failed to start.")
      waiting.clear()
      worker.terminate()
      worker=undefined
    }
  }
  return new Promise((resolve,reject) => {
    const id=++serial
    const timeout=setTimeout(() => { waiting.delete(id); reject(new Error("SCP verification timed out.")) },15000)
    waiting.set(id, error => { clearTimeout(timeout); if (error) reject(new Error(error)); else resolve() })
    worker.postMessage({...fields,id})
  })
}

export async function verifiedHead(call, profile, target) {
  const anchor=profile.scp, trust=scpTrustId(anchor), genesis=profile.genesis.slice(2)
  check(anchor && hex32.test(target) && anchor.genesis === genesis && /^[0-9a-f]{64}$/.test(anchor.terminal), "Import the independently agreed SCP quorum and terminal hash.")
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(trust))
  const key = "silt:scp-final:" + u8aToHex(new Uint8Array(digest))
  return navigator.locks.request(key, async () => {
    const saved = (await chrome.storage.local.get(key))[key]
    const previous = saved || {height:terminalHeight, hash:"0x"+anchor.terminal}
    check(Number.isSafeInteger(previous.height) && previous.height >= terminalHeight && hex32.test(previous.hash),
      "Invalid saved SCP checkpoint.")
    const end = await verifyFrom(call, anchor, trust, genesis, previous, target)
    if (!saved || end > previous.height) await chrome.storage.local.set({[key]:{height:end,hash:target}})
    return target
  })
}

async function verifyFrom(call, anchor, trust, genesis, previous, target) {
  const header=await call("chain_getHeader", target), end=Number.parseInt(header.number,16)
  check(Number.isSafeInteger(end) && end >= terminalHeight && end <= 0xffffffff, "Unexpected SCP finalized height.")
  check(end >= previous.height, "SCP finalized height went backwards.")
  const boundaries=new Set()
  for (let next=anchor.successor; next; next=next.successor) {
    check(boundaries.size < 16 && !boundaries.has(next.startHeight-1), "Invalid quorum rotation schedule.")
    boundaries.add(next.startHeight-1)
  }
  let parent=previous.hash
  for (let height=previous.height+1; height<=end; ++height) {
    const hash=height===end ? target : await call("chain_getBlockHash",height)
    check(hex32.test(hash), "Missing SCP ancestor.")
    const h=height===end ? header : await call("chain_getHeader",hash)
    const required=height===end || boundaries.has(height)
    const certificate=required ? certificateFrom(await call("chain_getBlock",hash)) : null
    await verify({trust,genesis,header:encodeHeader(h,height),parent:parent.slice(2),height,hash:hash.slice(2),certificate})
    parent=hash
  }
  check(parent === target, "SCP head conflicts with the verified checkpoint.")
  return end
}
