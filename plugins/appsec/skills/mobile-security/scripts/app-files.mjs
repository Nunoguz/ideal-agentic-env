// Readers for the files inside a built app: zip (.apk, .aab, .ipa), Android's binary and protobuf XML, Apple's property
// lists. Zero dependencies (Node >= 20). They read what the build really shipped, not the configuration it came from.
import { inflateRawSync } from "node:zlib";

/** [{ name, read() }] of a zip file, and the bytes in front of the central directory, where an APK keeps its signature. */
export function unzip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip file");
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  if (at === 0xffffffff || count === 0xffff) throw new Error("a zip64 file is not supported");
  const start = at;
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error("the zip directory is damaged");
    const [method, packed, size, n, extra, comment, local] = [buf.readUInt16LE(at + 10), buf.readUInt32LE(at + 20), buf.readUInt32LE(at + 24), buf.readUInt16LE(at + 28), buf.readUInt16LE(at + 30), buf.readUInt16LE(at + 32), buf.readUInt32LE(at + 42)];
    const name = buf.toString("utf8", at + 46, at + 46 + n);
    entries.push({
      name,
      size,
      read() {
        const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        const data = buf.subarray(from, from + packed);
        if (method === 0) return data;
        if (method === 8) return inflateRawSync(data, { maxOutputLength: Math.max(size, 1) });
        throw new Error(`${name}: compression method ${method} is not supported`);
      },
    });
    at += 46 + n + extra + comment;
  }
  return { entries, beforeDirectory: buf.subarray(Math.max(0, start - 1_048_576), start) };
}

/** Android's compiled XML (in an .apk) as { name, attrs, children }. Attribute names lose their namespace. */
export function binaryXml(buf) {
  if (buf.readUInt16LE(0) !== 0x0003) throw new Error("not a compiled Android XML file");
  let strings = [];
  const root = { name: "", attrs: {}, children: [] };
  const stack = [root];
  for (let at = buf.readUInt16LE(2); at + 8 <= buf.length; ) {
    const [type, header, size] = [buf.readUInt16LE(at), buf.readUInt16LE(at + 2), buf.readUInt32LE(at + 4)];
    if (size < 8) throw new Error("a damaged Android XML file");
    if (type === 0x0001) strings = stringPool(buf.subarray(at, at + size));
    else if (type === 0x0102) {
      const body = at + header;
      const node = { name: strings[buf.readUInt32LE(body + 4)], attrs: {}, children: [] };
      const [first, each, n] = [buf.readUInt16LE(body + 8), buf.readUInt16LE(body + 10), buf.readUInt16LE(body + 12)];
      for (let i = 0; i < n; i++) {
        const a = body + first + i * each;
        const [key, raw, kind, data] = [buf.readUInt32LE(a + 4), buf.readUInt32LE(a + 8), buf.readUInt8(a + 15), buf.readUInt32LE(a + 16)];
        node.attrs[strings[key]] = kind === 0x03 ? strings[data] : kind === 0x12 ? data !== 0 : kind === 0x01 ? `@${data.toString(16)}` : raw !== 0xffffffff ? strings[raw] : data;
      }
      stack.at(-1).children.push(node);
      stack.push(node);
    } else if (type === 0x0103) stack.pop();
    else if (type === 0x0104) stack.at(-1).text = strings[buf.readUInt32LE(at + header)];
    at += size;
  }
  return root.children[0];
}
function stringPool(b) {
  const [n, flags, start] = [b.readUInt32LE(8), b.readUInt32LE(16), b.readUInt32LE(20)];
  const utf8 = Boolean(flags & 0x100);
  return Array.from({ length: n }, (_, i) => {
    let at = start + b.readUInt32LE(28 + i * 4);
    const len = () => {
      const [step, high] = utf8 ? [1, 0x80] : [2, 0x8000];
      const read = () => (utf8 ? b.readUInt8(at) : b.readUInt16LE(at));
      let v = read();
      at += step;
      if (v & high) {
        v = ((v & (high - 1)) << (step * 8)) | read();
        at += step;
      }
      return v;
    };
    const chars = len();
    if (!utf8) return b.toString("utf16le", at, at + chars * 2);
    const bytes = len();
    return b.toString("utf8", at, at + bytes);
  });
}

/** The fields of one protobuf message: { number: [value, …] }, a Buffer for a nested message or string. */
function proto(buf) {
  const fields = {};
  let at = 0;
  const varint = () => {
    let [v, shift] = [0n, 0n];
    for (;;) {
      const byte = buf[at++];
      if (byte === undefined) throw new Error("a damaged protobuf file");
      v |= BigInt(byte & 0x7f) << shift;
      if (byte < 0x80) return v;
      shift += 7n;
    }
  };
  while (at < buf.length) {
    const tag = Number(varint());
    const kind = tag & 7;
    let value;
    if (kind === 0) value = Number(BigInt.asIntN(64, varint()));
    else if (kind === 2) {
      const n = Number(varint());
      value = buf.subarray(at, (at += n));
    } else if (kind === 5) value = buf.subarray(at, (at += 4));
    else if (kind === 1) value = buf.subarray(at, (at += 8));
    else throw new Error("a damaged protobuf file");
    (fields[tag >> 3] ??= []).push(value);
  }
  return fields;
}
/** The XML of an .aab: aapt2's XmlNode message, in the same shape as binaryXml. */
export function protoXml(buf) {
  const str = (v) => v?.[0]?.toString("utf8") ?? "";
  const node = (bytes) => {
    const f = proto(bytes);
    if (!f[1]) return { text: str(f[2]) };
    const e = proto(f[1][0]);
    const out = { name: str(e[3]), attrs: {}, children: [] };
    for (const a of e[4] ?? []) {
      const { 2: name, 3: value } = proto(a);
      const text = str(value);
      out.attrs[str(name)] = text === "true" ? true : text === "false" ? false : text;
    }
    for (const c of (e[5] ?? []).map(node)) c.name === undefined ? (out.text = (out.text ?? "") + c.text) : out.children.push(c);
    return out;
  };
  return node(buf);
}

/** A property list, XML or binary, as plain values. */
export function plist(buf) {
  return buf.subarray(0, 6).toString("latin1") === "bplist" ? binaryPlist(buf) : xmlPlist(buf.toString("utf8"));
}
function binaryPlist(b) {
  const t = b.length - 32;
  const [offSize, refSize, , top, table] = [b[t + 6], b[t + 7], 0, Number(b.readBigUInt64BE(t + 16)), Number(b.readBigUInt64BE(t + 24))];
  const int = (at, n) => (n === 8 ? Number(b.readBigInt64BE(at)) : b.readUIntBE(at, n));
  const read = (i, depth = 0) => {
    if (depth > 64) throw new Error("a damaged property list");
    let at = int(table + i * offSize, offSize);
    const [kind, low] = [b[at] >> 4, b[at] & 15];
    at++;
    const size = () => {
      if (low !== 15) return low;
      const n = 1 << (b[at] & 15);
      const v = int(at + 1, n);
      at += 1 + n;
      return v;
    };
    const refs = (from, n) => Array.from({ length: n }, (_, k) => int(from + k * refSize, refSize));
    if (kind === 0) return low === 9 ? true : low === 8 ? false : null;
    if (kind === 1) return low > 3 ? null : int(at, 1 << low);
    if (kind === 2) return low === 2 ? b.readFloatBE(at) : b.readDoubleBE(at);
    if (kind === 3) return b.readDoubleBE(at);
    const n = size();
    if (kind === 4) return b.subarray(at, at + n);
    if (kind === 5) return b.toString("latin1", at, at + n);
    if (kind === 6) return Buffer.from(b.subarray(at, at + n * 2)).swap16().toString("utf16le");
    if (kind === 10 || kind === 12) return refs(at, n).map((r) => read(r, depth + 1));
    if (kind === 13) return Object.fromEntries(refs(at, n).map((k, j) => [read(k, depth + 1), read(refs(at + n * refSize, n)[j], depth + 1)]));
    return null;
  };
  return read(top);
}
function xmlPlist(text) {
  const tokens = [...text.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<(\/?)(plist|dict|array|key|string|integer|real|true|false|date|data)\b[^>]*?(\/?)>([^<]*)/g)];
  let i = 0;
  const plain = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const value = () => {
    const [, , tag, empty, body] = tokens[i++];
    if (tag === "true" || tag === "false") return tag === "true";
    if (empty) return tag === "dict" ? {} : tag === "array" ? [] : "";
    if (tag === "dict" || tag === "array") {
      const out = tag === "dict" ? {} : [];
      while (tokens[i] && !(tokens[i][1] && tokens[i][2] === tag)) {
        if (tag === "array") out.push(value());
        else {
          const key = plain(tokens[i][4]);
          i += 2;
          out[key] = value();
        }
      }
      i++;
      return out;
    }
    i++;
    return tag === "integer" || tag === "real" ? Number(body) : plain(body);
  };
  while (tokens[i] && tokens[i][2] === "plist") i++;
  if (!tokens[i]) throw new Error("not a property list");
  return value();
}
