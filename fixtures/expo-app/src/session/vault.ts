// The refresh token in the iOS Keychain or the Android Keystore.
import * as SecureStore from "expo-secure-store";
import Storage from "expo-sqlite/kv-store";
import type { Vault } from "./session";

const KEY = "session.refresh";
const MARK = "session.installed";
// Not in a backup and not on another device. A background task that needs the token uses AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY.
const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const vault: Vault = {
  async get() {
    // iOS keeps Keychain items when the app is deleted. A new install must not open the last person's session.
    if ((await Storage.getItem(MARK)) === null) {
      await SecureStore.deleteItemAsync(KEY, options);
      await Storage.setItem(MARK, "1");
      return null;
    }
    try {
      return await SecureStore.getItemAsync(KEY, options);
    } catch {
      // Android: the key is gone (a restored backup, a changed screen lock). The value can never be read again.
      await SecureStore.deleteItemAsync(KEY, options);
      return null;
    }
  },
  set: (value) => SecureStore.setItemAsync(KEY, value, options),
  clear: () => SecureStore.deleteItemAsync(KEY, options),
};
