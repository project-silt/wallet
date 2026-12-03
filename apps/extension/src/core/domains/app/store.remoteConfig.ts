import { StorageProvider } from "../../libs/Store"
import remoteConfigDefault from "./remoteConfig.default.json"
import type { RemoteConfigStoreData } from "./types"

const DEFAULT_REMOTE_CONFIG = remoteConfigDefault as RemoteConfigStoreData

// The localnet build uses the bundled configuration. Production Talisman flags
// can activate services that do not apply to Silt.
class RemoteConfigStore extends StorageProvider<RemoteConfigStoreData> {
  async init() {}

  async reset() {
    await this.replace(DEFAULT_REMOTE_CONFIG)
  }
}

export const remoteConfigStore = new RemoteConfigStore("remoteConfig", DEFAULT_REMOTE_CONFIG)
