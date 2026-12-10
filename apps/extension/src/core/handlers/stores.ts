import { type AppStoreData, appStore } from "../domains/app/store.app"
import { type PasswordStoreData, passwordStore } from "../domains/app/store.password"
import { type SettingsStoreData, settingsStore } from "../domains/app/store.settings"

export type TabStore = {
  app: typeof appStore
  settings: typeof settingsStore
}

export type ExtensionStore = TabStore & {
  password: typeof passwordStore
}

type GettableStores = {
  app: [typeof appStore, AppStoreData]
  password: [typeof passwordStore, PasswordStoreData]
  settings: [typeof settingsStore, SettingsStoreData]
}
// Stores that expose the .get method
type GettableStoreKeys = keyof GettableStores

export type GettableStoreData = { [K in GettableStoreKeys]: GettableStores[K][1] }

export const tabStores = {
  app: appStore,
  settings: settingsStore,
}

export const extensionStores = {
  ...tabStores,
  password: passwordStore,
}

const localStorageStores: { [K in GettableStoreKeys]: GettableStores[K][0] } = {
  app: appStore,
  password: passwordStore,
  settings: settingsStore,
}

// utility functions used in tests
const getStoreData = async <K extends GettableStoreKeys>([storeName, store]: [
  K,
  GettableStores[K][0],
]) => {
  return [storeName, await store.get()]
}

export const getLocalStorage = async (): Promise<GettableStoreData> =>
  Object.fromEntries(
    await Promise.all(
      Object.entries(localStorageStores).map(([storeName, store]) =>
        getStoreData([storeName as GettableStoreKeys, store])
      )
    )
  )

export const setLocalStorage = async <T extends GettableStoreKeys>(
  data: Partial<{
    [K in GettableStoreKeys]: Partial<GettableStoreData[K]>
  }>
) => {
  return Promise.all(
    (Object.entries(data) as Array<[T, Partial<GettableStoreData[T]>]>).map(
      async ([storeName, storeData]) => await localStorageStores[storeName].set(storeData as never)
    )
  )
}

export type Store = ExtensionStore | TabStore
