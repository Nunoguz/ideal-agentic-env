import { targetOf } from "./route";

const id = "0b4f6a52-6c1d-4a0e-9b7a-1f0b2f9c3d4e";

test("a tap leads to a known screen", () => {
  expect(targetOf({ type: "tasks" })).toEqual({ pathname: "/" });
  expect(targetOf({ type: "task", id })).toEqual({ pathname: "/task/[id]", params: { id } });
});

test("anything else leads nowhere", () => {
  for (const data of [null, undefined, "task", {}, { type: "task" }, { type: "task", id: "../settings" }, { type: "debug" }, { url: "https://example.com" }]) expect(targetOf(data)).toBeNull();
});
