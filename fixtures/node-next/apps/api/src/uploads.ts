import { createHash, randomUUID } from "node:crypto";
import { open, rename, rm } from "node:fs/promises";
import { join } from "node:path";

const ascii = (text: string) => Buffer.from(text, "latin1");
const startsWith = (head: Buffer, text: string, at = 0) => head.subarray(at, at + text.length).equals(ascii(text));

/** The type by content, or null. Extend the list only with types that cannot carry scripts. */
export function detectType(head: Buffer): string | null {
  if (startsWith(head, "\x89PNG\r\n\x1a\n")) return "image/png";
  if (startsWith(head, "\xff\xd8\xff")) return "image/jpeg";
  if (startsWith(head, "RIFF") && startsWith(head, "WEBP", 8)) return "image/webp";
  if (startsWith(head, "%PDF-")) return "application/pdf";
  return null;
}

export class UploadRefused extends Error {
  readonly status: 413 | 415;
  constructor(status: 413 | 415) {
    super(status === 413 ? "The file is too large." : "This type of file is not accepted.");
    this.status = status;
  }
}

export interface StoredFile { id: string; type: string; size: number; sha256: string }

/** Streams a file into `folder` under a random id. Whatever goes wrong, no part of the file stays. */
export async function storeUpload(source: AsyncIterable<Uint8Array>, folder: string, limits: { maxBytes: number; types: string[] }): Promise<StoredFile> {
  const id = randomUUID();
  const partial = join(folder, `${id}.partial`);
  const hash = createHash("sha256");
  let size = 0;
  let head = Buffer.alloc(0);
  let type: string | null = null;
  const check = (last: boolean) => {
    if (type || (head.length < 12 && !last)) return;
    type = detectType(head);
    if (!type || !limits.types.includes(type)) throw new UploadRefused(415);
  };
  const target = await open(partial, "wx", 0o600);
  try {
    for await (const chunk of source) {
      size += chunk.length;
      if (size > limits.maxBytes) throw new UploadRefused(413);
      if (head.length < 12) head = Buffer.concat([head, chunk.subarray(0, 12)]);
      check(false);
      hash.update(chunk);
      await target.appendFile(chunk);
    }
    check(true);
    await target.close();
    await rename(partial, join(folder, id));
    return { id, type: type!, size, sha256: hash.digest("hex") };
  } catch (error) {
    await target.close(); // first, or the file could still appear after the removal
    await rm(partial, { force: true });
    throw error;
  }
}

/** Response headers for a stored file. `name` is what the user called it. */
export function downloadHeaders(file: { type: string; size: number }, name: string): Record<string, string> {
  const fallback = name.replace(/[^\w. -]/g, "_").slice(0, 100);
  const encoded = encodeURIComponent(name.toWellFormed()).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return {
    "content-type": file.type,
    "content-length": String(file.size),
    "content-disposition": `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`,
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
    "cache-control": "private, no-store",
  };
}
