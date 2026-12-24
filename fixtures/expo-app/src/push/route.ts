// Where a tapped notification leads. Its data comes from outside: it picks one of the app's own routes by type, and
// never brings a URL. No Expo import here: route.test.ts runs it in Node.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Target = { pathname: "/" } | { pathname: "/task/[id]"; params: { id: string } };

export function targetOf(data: unknown): Target | null {
  const d = data as { type?: unknown; id?: unknown } | null | undefined;
  if (d?.type === "tasks") return { pathname: "/" };
  if (d?.type === "task" && typeof d.id === "string" && UUID.test(d.id)) return { pathname: "/task/[id]", params: { id: d.id } };
  return null;
}
