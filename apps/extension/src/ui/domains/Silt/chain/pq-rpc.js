import {pinnedRpcClient} from "./pq-client.js"

export const publicRpc = pinnedRpcClient(() => chrome.runtime.getURL("silt-pq/worker.js"))
