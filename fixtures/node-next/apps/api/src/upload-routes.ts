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
