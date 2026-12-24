# File uploads in Node

Read `uploads.md` first: it holds the decisions, the rules and the test list. The files below are compiled in
strict mode and tested on Node 24 over HTTP.

## Libraries

| Need | Use |
| --- | --- |
| Multipart forms | `@fastify/multipart` (streams); in NestJS `FileInterceptor` with a size limit |
| Decoding and writing images again | `sharp`: `sharp(input, { limitInputPixels: 50_000_000 }).rotate()`; the output has no metadata by default |
| Object storage | The storage's S3 client, with `@aws-sdk/s3-presigned-post` for direct uploads |

## Accepting a stream

```ts file=node-next/apps/api/src/uploads.ts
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
```

## Fastify

```ts file=node-next/apps/api/src/upload-routes.ts
import { createReadStream } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import multipart from "@fastify/multipart";
import type { FastifyInstance } from "fastify";
import { downloadHeaders, type StoredFile, storeUpload, UploadRefused } from "./uploads.ts";

const MAX_BYTES = 10_000_000;
const TYPES = ["image/jpeg", "image/png", "application/pdf"];

export interface ReceiptStore {
  insert(ownerId: string, file: StoredFile, name: string): Promise<void>;
  /** With the owner in the WHERE. */
  find(ownerId: string, id: string): Promise<{ id: string; type: string; size: number; name: string } | null>;
}

export async function receiptRoutes(app: FastifyInstance, { folder, store }: { folder: string; store: ReceiptStore }) {
  // One byte above our own limit. At its limit the parser ends the stream quietly, so a file cut there would look complete.
  await app.register(multipart, { limits: { fileSize: MAX_BYTES + 1, files: 1, fields: 5 } });

  app.post("/receipts", async (request, reply) => {
    const part = await request.file();
    if (!part) return reply.code(400).send({ title: "Send one file." });
    let file: StoredFile;
    try {
      file = await storeUpload(part.file, folder, { maxBytes: MAX_BYTES, types: TYPES });
    } catch (error) {
      // Read the rest and throw it away: a client that is still sending would otherwise never see the answer.
      request.raw.unpipe().resume();
      if (error instanceof UploadRefused) return reply.code(error.status).send({ title: error.message });
      throw error;
    }
    try {
      await store.insert(request.session!.userId, file, part.filename.toWellFormed().slice(0, 255));
    } catch (error) {
      await rm(join(folder, file.id), { force: true });
      throw error;
    }
    return reply.code(201).send({ id: file.id });
  });

  app.get<{ Params: { id: string } }>("/receipts/:id", { schema: { params: { type: "object", required: ["id"], properties: { id: { type: "string", format: "uuid" } } } } }, async (request, reply) => {
    const file = await store.find(request.session!.userId, request.params.id);
    if (!file) return reply.code(404).send({ title: "No such receipt." });
    // The path uses the id from the database, never a value from the request.
    return reply.headers(downloadHeaders(file, file.name)).send(createReadStream(join(folder, file.id)));
  });
}
```

- **`request.file()` does not tell you that the parser cut the file:** `throwFileSizeLimit` acts only in `toBuffer()` and
  `saveRequestFiles()`. Keep the parser's `fileSize` above `maxBytes`, as here.
- Set Fastify's `requestTimeout` (its default is none): it also limits how long the rest of a refused body is read. The proxy's body
  limit stops the really large ones earlier.
- `request.session` comes from `auth-stack.md`.
