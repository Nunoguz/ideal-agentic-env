import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, BackHandler } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GameView } from "./game-view.tsx";

const mockSaved = new Map<string, string>();
const mockInject = jest.fn();
let mockText: () => Promise<string>;
jest.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => ({ localUri: "file:///game.html" }) }) } }));
jest.mock("expo-file-system", () => ({ File: class { text = () => mockText(); } }));
jest.mock("expo-splash-screen", () => ({ hideAsync: jest.fn(async () => {}) }));
jest.mock("expo-haptics", () => ({ impactAsync: jest.fn(async () => {}), ImpactFeedbackStyle: { Light: "light", Heavy: "heavy" } }));
jest.mock("expo-keep-awake", () => ({ activateKeepAwakeAsync: jest.fn(async () => {}), deactivateKeepAwake: jest.fn(async () => {}) }));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: { getAllKeysSync: () => [...mockSaved.keys()], getItemSync: (k: string) => mockSaved.get(k) ?? null, setItemSync: (k: string, v: string) => void mockSaved.set(k, v), removeItemSync: (k: string) => mockSaved.delete(k) },
}));
jest.mock("react-native-webview", () => {
  const { View } = jest.requireActual("react-native");
  const { useImperativeHandle } = jest.requireActual("react");
  return {
    WebView: ({ ref, ...props }: { ref: unknown }) => {
      useImperativeHandle(ref, () => ({ injectJavaScript: mockInject }));
      return <View {...props} />;
    },
  };
});

const insets = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, right: 0, bottom: 34, left: 0 } };
const show = async () => {
  await render(<SafeAreaProvider initialMetrics={insets}><GameView /></SafeAreaProvider>);
  mockInject.mockClear();
  return screen.findByTestId("game");
};
const say = (message: unknown) => fireEvent(screen.getByTestId("game"), "message", { nativeEvent: { data: JSON.stringify(message) } });
const source = () => (screen.getByTestId("game").props as { source: { html: string; baseUrl: string } }).source;

beforeEach(() => {
  mockSaved.clear();
  mockInject.mockClear();
  mockText = async () => "<head><!--app--></head>";
});

test("the game gets its saves and the safe area, and its saves come back into the app", async () => {
  mockSaved.set("game.best", "12").set("other", "secret");
  await show();
  expect(source().html).toContain('"stored":{"best":"12"}');
  expect(source().html).toContain('"top":47');
  await say({ type: "store", key: "best", value: "11" });
  await say({ type: "store", key: "gone", value: null });
  expect(mockSaved.get("game.best")).toBe("11");
});

test("leaving the app pauses the game; back pauses first and leaves afterwards", async () => {
  const listen = jest.spyOn(AppState, "addEventListener");
  const back = jest.spyOn(BackHandler, "addEventListener");
  await show();
  const change = listen.mock.calls.at(-1)![1] as (s: string) => void;
  const press = back.mock.calls.at(-1)![1] as () => boolean;
  change("active");
  expect(mockInject).not.toHaveBeenCalled();
  change("inactive");
  expect(mockInject.mock.calls[0]![0]).toContain('new Event("blur")');
  expect(press()).toBe(false);
  await say({ type: "playing", on: true });
  expect(press()).toBe(true);
  expect(mockInject).toHaveBeenCalledTimes(2);
  await say({ type: "playing", on: false });
  expect(press()).toBe(false);
});

test("the menu opens other games of the page, and nothing else", async () => {
  const go = (url: string) => (screen.getByTestId("game").props as { onShouldStartLoadWithRequest(r: { url: string }): boolean }).onShouldStartLoadWithRequest({ url });
  await show();
  expect(go("https://game.invalid/")).toBe(true);
  for (const url of ["https://example.com/", "tel:112", "file:///etc/hosts"]) expect(go(url)).toBe(false);
  expect(source().baseUrl).toBe("https://game.invalid/");
  await act(async () => expect(go("https://game.invalid/?view=ruin")).toBe(false));
  expect(source().baseUrl).toBe("https://game.invalid/?view=ruin");
});

test("a page that the system ended comes back with the stored run", async () => {
  await show();
  await say({ type: "store", key: "run.a", value: "{}" });
  await fireEvent(screen.getByTestId("game"), "contentProcessDidTerminate");
  expect(source().html).toContain('"run.a":"{}"');
});

test("a game that cannot be read says so and can be tried again", async () => {
  mockText = async () => Promise.reject(new Error("no"));
  await render(<SafeAreaProvider initialMetrics={insets}><GameView /></SafeAreaProvider>);
  expect(await screen.findByRole("alert")).toBeTruthy();
  mockText = async () => "<head><!--app--></head>";
  await fireEvent.press(screen.getByRole("button"));
  await waitFor(() => expect(screen.getByTestId("game")).toBeTruthy());
});
