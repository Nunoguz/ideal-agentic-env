/** Who may do what, as requests. Framework-free: `send` is the test client of the application. */
export interface Reply { status: number; body: any }
export type Send = (method: string, path: string, user: string | null, body?: unknown) => Promise<Reply>;

export interface Rule {
  /** As in the OpenAPI document: "GET /items/{id}". */
  action: string;
  /** The users of the access matrix, null for nobody signed in, and the statuses each may get. */
  expect: [user: string | null, ...statuses: number[]][];
  /** A valid body, so that a refusal comes from the permission and not from the validation. */
  body?: unknown;
}
export interface Matrix {
  rules: Rule[];
  /** Creates a record of `owner` and returns its id. Called for every request, so that no request changes the next one's record. */
  create(owner: string): Promise<string>;
  owner: string;
  /** Reads the owner's record, to see whether a refused request changed it all the same. */
  read(id: string): Promise<unknown>;
}

/** Everything an attacker could use. An empty list is the passing test. */
export async function findAbuse(send: Send, matrix: Matrix): Promise<string[]> {
  const found: string[] = [];
  for (const { action, expect, body } of matrix.rules) {
    const [method, path] = action.split(" ") as [string, string];
    for (const [user, ...statuses] of expect) {
      const id = await matrix.create(matrix.owner);
      const before = JSON.stringify(await matrix.read(id));
      const reply = await send(method, path.replace(/\{\w+\}/, id), user, body);
      const who = `${action} as ${user ?? "nobody"}`;
      if (!statuses.includes(reply.status)) found.push(`${who}: ${reply.status} instead of ${statuses.join(" or ")}`);
      if (Math.min(...statuses) >= 400 && JSON.stringify(await matrix.read(id)) !== before) found.push(`${who}: the record changed`);
    }
  }
  return found;
}

/** Operations of the OpenAPI document that no rule covers: a new endpoint fails here until somebody decides who may call it. */
export const uncovered = (paths: Record<string, object>, rules: Rule[], open: string[] = []) =>
  Object.entries(paths)
    .flatMap(([path, operations]) => Object.keys(operations).filter((m) => /^(get|post|put|patch|delete)$/.test(m)).map((m) => `${m.toUpperCase()} ${path}`))
    .filter((action) => !open.includes(action) && !rules.some((r) => r.action === action));

/**
 * Sends each field that a client must not set, one at a time, with a valid body. It must be refused (4xx) or have no effect.
 * `stored` reads the created record where every column shows, from the repository when the answer leaves some out.
 */
export async function findExtraFields(send: Send, action: string, user: string, valid: () => object, extra: Record<string, unknown>, stored: (reply: Reply) => Promise<any>) {
  const found: string[] = [];
  const [method, path] = action.split(" ") as [string, string];
  for (const [field, value] of Object.entries(extra)) {
    const reply = await send(method, path, user, { ...valid(), [field]: value });
    if (reply.status >= 500) found.push(`${action} with "${field}": ${reply.status}`);
    if (reply.status < 400 && JSON.stringify((await stored(reply))?.[field]) === JSON.stringify(value)) found.push(`${action}: a client can set "${field}"`);
  }
  return found;
}
