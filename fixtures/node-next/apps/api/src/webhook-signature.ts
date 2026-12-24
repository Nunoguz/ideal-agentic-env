import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_SECONDS = 300;
const keyOf = (secret: string) => Buffer.from(secret.replace(/^whsec_/, ""), "base64");

/** The value of `webhook-signature` (Standard Webhooks, symmetric). */
export function signWebhook(secret: string, id: string, timestamp: number, rawBody: Uint8Array): string {
  return `v1,${createHmac("sha256", keyOf(secret)).update(`${id}.${timestamp}.`).update(rawBody).digest("base64")}`;
}

/** The event id when the request is genuine and recent, otherwise null. Pass the old and the new secret during a change. */
export function verifyWebhook(
  secrets: string[],
  headers: Record<string, string | string[] | undefined>,
  rawBody: Uint8Array,
  now = new Date(),
): string | null {
  const { "webhook-id": id, "webhook-timestamp": sentAt, "webhook-signature": signatures } = headers;
  if (typeof id !== "string" || typeof sentAt !== "string" || typeof signatures !== "string" || !/^\d{1,12}$/.test(sentAt)) return null;
  if (Math.abs(now.getTime() / 1000 - Number(sentAt)) > TOLERANCE_SECONDS) return null;
  const given = signatures.split(" ").map((s) => Buffer.from(s));
  const ok = secrets.some((secret) => {
    if (keyOf(secret).length < 24) throw new Error("a webhook secret has at least 24 bytes");
    const expected = Buffer.from(signWebhook(secret, id, Number(sentAt), rawBody));
    return given.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
  });
  return ok ? id : null;
}
