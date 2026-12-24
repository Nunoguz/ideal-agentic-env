import { scrub, scrubText } from "./scrub";

test("texts lose addresses, tokens, queries and long numbers, and keep what helps", () => {
  expect(scrubText("GET https://api.example.com/tasks?q=ada failed for ada@example.com")).toBe("GET https://api.example.com/tasks failed for [email]");
  expect(scrubText("Bearer abc.def-ghi and eyJhbGci.eyJzdWIi.sig")).toBe("[credential] and [token]");
  expect(scrubText("card 4111 1111 1111 1111, phone 05321234567, line 42 of 1280")).toBe("card [number], phone [number], line 42 of 1280");
});

test("a report loses known personal fields at any depth", () => {
  const event = { message: "x", user: { id: "u1", email: "ada@example.com" }, request: { url: "https://a.example/b?c=d", headers: { cookie: "s" } }, breadcrumbs: [{ category: "fetch", data: { body: "secret" }, message: "ada@example.com" }] };
  expect(scrub(event)).toEqual({ message: "x", user: { id: "u1" }, request: { url: "https://a.example/b" }, breadcrumbs: [{ category: "fetch", message: "[email]" }] });
  expect(event.user.email).toBe("ada@example.com"); // the original is not touched
});

test("the release keeps its name, although it looks like an email, or no report finds its source maps", () => {
  expect(scrub({ release: "dev.example.app@1.0.0+1", dist: "1", tags: { release: "ada@example.com" } })).toEqual({ release: "dev.example.app@1.0.0+1", dist: "1", tags: { release: "[email]" } });
});
