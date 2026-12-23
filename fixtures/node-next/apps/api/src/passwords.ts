import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(argon2);
const CURRENT = { memory: 19456, passes: 2, parallelism: 1 };
const b64 = (b: Buffer) => b.toString("base64").replace(/=+$/, "");

const hashWith = (password: string, nonce: Buffer, p: typeof CURRENT, tagLength = 32) =>
  derive("argon2id", { message: password.normalize("NFKC"), nonce, tagLength, ...p }) as Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const { memory, passes, parallelism } = CURRENT;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${b64(salt)}$${b64(await hashWith(password, salt, CURRENT))}`;
}

const DUMMY = hashPassword(randomBytes(16).toString("hex"));

/** Pass null when there is no such account: it takes the same time and is never ok. */
export async function verifyPassword(password: string, stored: string | null): Promise<{ ok: boolean; rehash: boolean }> {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/.exec(stored ?? (await DUMMY));
  if (!m) throw new Error("unknown password hash format");
  const p = { memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]) };
  const expected = Buffer.from(m[5]!, "base64");
  const actual = await hashWith(password, Buffer.from(m[4]!, "base64"), p, expected.length);
  const ok = timingSafeEqual(actual, expected) && stored !== null;
  return { ok, rehash: ok && (p.memory !== CURRENT.memory || p.passes !== CURRENT.passes || p.parallelism !== CURRENT.parallelism) };
}
