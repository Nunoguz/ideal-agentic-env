// The phone's parts that Node does not have. Everything else in the tests is the app's own code.
jest.mock("expo-secure-store", () => {
  const values = new Map<string, string>();
  return {
    __values: values,
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
    getItemAsync: jest.fn(async (k: string) => values.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => void values.set(k, v)),
    deleteItemAsync: jest.fn(async (k: string) => void values.delete(k)),
  };
});
jest.mock("expo-sqlite/kv-store", () => {
  const values = new Map<string, string>();
  return { __esModule: true, default: { __values: values, getItem: async (k: string) => values.get(k) ?? null, setItem: async (k: string, v: string) => void values.set(k, v) } };
});
