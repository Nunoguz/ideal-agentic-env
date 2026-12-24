import * as SecureStore from "expo-secure-store";
import Storage from "expo-sqlite/kv-store";
import { vault } from "./vault";

const keychain = (SecureStore as unknown as { __values: Map<string, string> }).__values;
const files = (Storage as unknown as { __values: Map<string, string> }).__values;

test("a new install does not open the session that the Keychain kept from the deleted app", async () => {
  keychain.set("session.refresh", "from-the-last-install");
  expect(await vault.get()).toBeNull();
  expect(keychain.size).toBe(0);
  await vault.set("mine");
  expect(await vault.get()).toBe("mine");
});

test("a value that can no longer be decrypted is no session, not a crash", async () => {
  files.set("session.installed", "1");
  keychain.set("session.refresh", "x");
  jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error("could not decrypt"));
  expect(await vault.get()).toBeNull();
  expect(keychain.size).toBe(0);
});
