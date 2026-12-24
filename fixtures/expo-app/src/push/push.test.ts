import * as Notifications from "expo-notifications";
import { forgetPush, turnOnPush } from "./push";

jest.mock("../crash/crash", () => ({ reportError: jest.fn() }));
jest.mock("expo-router", () => ({ useRouter: jest.fn() }));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  AndroidImportance: { DEFAULT: 3 },
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  getDevicePushTokenAsync: jest.fn(),
  dismissAllNotificationsAsync: jest.fn(async () => {}),
}));
const token = jest.mocked(Notifications.getDevicePushTokenAsync);
const api = jest.fn(async () => ({}) as never);

beforeEach(() => api.mockClear());
afterEach(() => jest.useRealTimers());

test("the token is saved after the person said yes", async () => {
  token.mockResolvedValue({ type: "ios", data: "abc" });
  await expect(turnOnPush(api)).resolves.toBe("on");
  await new Promise(setImmediate);
  expect(api).toHaveBeenCalledWith("/push-tokens", { method: "PUT", body: { platform: "ios", token: "abc" } });
});

test("a push service that never answers holds up neither the screen nor the sign-out", async () => {
  jest.useFakeTimers();
  token.mockReturnValue(new Promise(() => {}));
  await expect(turnOnPush(api)).resolves.toBe("on");
  const out = expect(forgetPush(api)).rejects.toThrow("no answer in time");
  await jest.advanceTimersByTimeAsync(3000);
  await out;
  expect(api).not.toHaveBeenCalled();
});
