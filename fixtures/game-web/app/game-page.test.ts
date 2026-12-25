import { addressOf, insetsScript, pageFor, readMessage, searchOf } from "./game-page.ts";

const insets = { top: 0, right: 0, bottom: 0, left: 0 };

test("a save cannot leave its script, whatever is in it", () => {
  const text = "</script><script>alert(1)</script><!--";
  const page = pageFor("<head><!--app--></head>", { stored: { a: text }, insets });
  expect(page.match(/<\/?script/g)).toHaveLength(2);
  const code = /<script>globalThis.__app=(.*)<\/script>/.exec(page)![1]!;
  expect(JSON.parse(code)).toEqual({ stored: { a: text }, insets });
  expect(() => pageFor("<head></head>", { stored: {}, insets })).toThrow(/npm run game/);
});

test("only the game's own address counts as the game", () => {
  expect(searchOf(addressOf("?view=ruin"))).toBe("?view=ruin");
  expect(searchOf(addressOf(""))).toBe("");
  for (const url of ["https://game.invalid.example/", "https://game.invalid/other", "https://example.com/?view=ruin", "javascript:alert(1)", "about:blank", ""]) expect(searchOf(url)).toBeNull();
});

test("a turned phone gets its new safe area", () => {
  const set = jest.fn();
  new Function("document", insetsScript({ top: 0, right: 59, bottom: 21, left: 59 }))({ documentElement: { style: { setProperty: set } } });
  expect(set.mock.calls).toEqual([["--safe-top", "0px"], ["--safe-right", "59px"], ["--safe-bottom", "21px"], ["--safe-left", "59px"]]);
});

test("a message is checked before it is used", () => {
  expect(readMessage('{"type":"store","key":"k","value":null}')).toEqual({ type: "store", key: "k", value: null });
  expect(readMessage('{"type":"playing","on":true}')).toEqual({ type: "playing", on: true });
  for (const text of ["", "null", "1", "[]", "{}", '{"type":"store","key":1,"value":"x"}', '{"type":"store","key":"k","value":5}', '{"type":"buzz","kind":"long"}', '{"type":"eval"}']) expect(readMessage(text)).toBeNull();
});
