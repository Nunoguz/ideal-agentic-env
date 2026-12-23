import { expect, test } from "vitest";
import { argumentsOf, checkMessages } from "../src/check-messages.ts";
import { formats } from "../src/formats.ts";

test("a moment depends on the time zone, a calendar day does not", () => {
  const at = new Date("2026-03-28T22:30:00Z");
  expect(formats("en-GB", "Europe/Istanbul").dateTime(at)).toBe("29 Mar 2026, 01:30");
  expect(formats("en-GB", "America/New_York").dateTime(at)).toBe("28 Mar 2026, 18:30");
  for (const zone of ["Pacific/Honolulu", "Asia/Tokyo"]) expect(formats("tr-TR", zone).day("2026-03-29")).toBe("29 Mar 2026");
});

test("money knows how many digits the currency has", () => {
  const f = formats("en-US", "UTC");
  expect([f.money(123456, "USD"), f.money(1234, "JPY"), f.money(1234567, "KWD")].map((s) => s.replace("\u00a0", " "))).toEqual(["$1,234.56", "¥1,234", "KWD 1,234.567"]);
});

test("a typed number is read in the person's locale, or refused", () => {
  const read = (locale: string, typed: string) => formats(locale, "UTC").parseNumber(typed);
  expect(read("tr-TR", "1.234,5")).toBe(1234.5);
  expect(read("en-US", "1,234.5")).toBe(1234.5);
  expect(read("en-US", "-0.5")).toBe(-0.5);
  expect(read("en-IN", "12,34,567")).toBe(1234567);
  expect(read("fr-FR", "1 234,5")).toBe(1234.5);
  expect(read("ar-EG", "١٢٣")).toBe(123);
  // "1.5" typed in Turkish is not 15.
  for (const [locale, typed] of [["tr-TR", "1.5"], ["en-US", "1,5"], ["en-US", "1.2.3"], ["en-US", ""], ["en-US", "12a"], ["en-US", "1e5"]] as const) expect(read(locale, typed), `${locale} ${typed}`).toBeNull();
});

test("Turkish letters: search and order", () => {
  const f = formats("tr-TR", "Europe/Istanbul");
  expect(f.contains("IŞIK Ltd", "ışık")).toBe(true);
  expect(f.contains("İzmir", "iz")).toBe(true);
  expect(["Zeytin", "Çay", "Cam", "Dal", "10", "9"].sort(f.compare)).toEqual(["9", "10", "Cam", "Çay", "Dal", "Zeytin"]);
});

test("a translation has every message, argument and plural form", () => {
  const en = { hello: "Hello {name}", files: "{n, plural, one {# file of {owner}} other {# files of {owner}}}", quote: "It''s '{'literal'}'", "old.key": "x" };
  expect(checkMessages(en, { hello: "Merhaba {name}", files: "{n, plural, one {{owner} için # dosya} other {{owner} için # dosya}}", quote: "'{'aynen'}'", "old.key": "y" }, "tr")).toEqual([]);
  expect(
    checkMessages(en, { hello: "Cześć {imie}", files: "{n, plural, one {# plik {owner}} other {# plików {owner}}}", quote: " ", "old.key": "{n, plural, one {x}", extra: "z" }, "pl"),
  ).toEqual(["hello: {name} is missing", "hello: {imie} is unknown", 'files: {n} has no "few"', 'files: {n} has no "many"', "quote: missing", 'old.key: a bracket is not closed in "{n, plural, one {x}"', "extra: not used any more"]);
  expect(Object.fromEntries(argumentsOf("{n, plural, offset:1 =0 {none} other {{n} left}} {at, date, short}"))).toEqual({ n: { type: "plural", branches: ["=0", "other"] }, at: { type: "date", branches: [] } });
  expect(() => argumentsOf("a } b")).toThrow(/too many/);
});
