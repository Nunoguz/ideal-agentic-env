import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { IsoParts } from "./iso-parts.tsx";
import { Layers } from "./layers.tsx";
import { RoomView } from "./room-view.tsx";

// Without a graphics card, as on an old phone: the canvas is there, and no adapter answers.
jest.mock("react-native-webgpu", () => {
  const { View } = jest.requireActual("react-native");
  const { useImperativeHandle, createElement } = jest.requireActual("react");
  return {
    Canvas: ({ ref, ...props }: { ref: never }) => {
      useImperativeHandle(ref, () => ({ getContext: () => null }));
      return createElement(View, { testID: "canvas", ...props });
    },
  };
});
jest.mock("three/webgpu", () => ({ WebGPURenderer: jest.fn() })); // ES modules, which Jest does not load
jest.mock("./scene/room.ts", () => ({ createRoom: jest.fn() }));

jest.mock("react-native-reanimated", () => ({ __esModule: true, ...jest.requireActual("react-native-reanimated"), useReducedMotion: jest.fn() }));
const calm = (on: boolean) => jest.mocked(Reanimated.useReducedMotion).mockReturnValue(on);
beforeAll(() => Reanimated.setUpTests());
const y = (id: string) => {
  const { transform } = Object.assign({}, ...[screen.getByTestId(id, { includeHiddenElements: true }).props.style].flat(3)) as { transform: { translateY: number }[] };
  return transform[0]!.translateY;
};

test("layers: the far one stays behind more than the near one; with reduced motion both scroll with the page", async () => {
  const scroll = { get: () => 100, value: 100 } as Reanimated.SharedValue<number>;
  const layers = [0.2, 0.6].map((depth) => ({ depth, picture: <Text>hill</Text> }));
  const view = <Layers scroll={scroll} height={400} layers={layers}><Text>words</Text></Layers>;
  calm(false);
  const { unmount } = await render(view);
  expect([y("layer-0"), y("layer-1")]).toEqual([80, 40]);
  await unmount();
  calm(true);
  await render(view);
  expect([y("layer-0"), y("layer-1")]).toEqual([0, 0]);
  expect(screen.queryByText("hill")).toBeNull(); // a picture, not something to read
  expect(screen.getByText("words")).toBeTruthy();
});

test("parts: they lie on each other in order, and the button says what it does", async () => {
  calm(true);
  await render(<IsoParts line="black" parts={[{ name: "Base", colour: "red" }, { name: "Light", colour: "blue" }]} />);
  expect(y("part-0")).toBeCloseTo(0);
  expect(y("part-1")).toBeCloseTo(-16 * Math.sqrt(2 / 3));
  await fireEvent.press(screen.getByRole("button", { name: "Take it apart" }));
  // How far they move is up to the native driver, which a test does not have: that was looked at on both systems.
  expect(screen.getByRole("button", { name: "Put it together", expanded: true })).toBeTruthy();
});

test("room: without WebGPU the still picture stays, with its words and without buttons that do nothing", async () => {
  calm(false);
  await render(<RoomView says="A lamp on a small table." still={<Text>still</Text>} />);
  const stage = screen.getByLabelText("A lamp on a small table.");
  expect(screen.getAllByRole("button")).toHaveLength(2);
  await fireEvent(stage, "layout", { nativeEvent: { layout: { width: 300, height: 225 } } });
  await act(() => new Promise((r) => setTimeout(r, 50)));
  expect(screen.queryByTestId("canvas")).toBeNull();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
  expect(screen.getByText("still", { includeHiddenElements: true })).toBeTruthy();
});
