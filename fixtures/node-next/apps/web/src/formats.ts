/** One per request or per user. The locale and the time zone are always given: the server's own differ from the browser's. */
export function formats(locale: string, timeZone: string) {
  const instant = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone });
  const calendarDay = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const parts = new Intl.NumberFormat(locale, { useGrouping: true }).formatToParts(-11111.5);
  const symbol = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const digits = [...new Intl.NumberFormat(locale, { useGrouping: false }).format(9876543210)].reverse();
  return {
    /** A moment: an order was placed. */
    dateTime: (at: Date) => instant.format(at),
    /** A day without a time: a birthday, "2026-03-29". It is the same day everywhere. */
    day: (iso: string) => calendarDay.format(new Date(`${iso}T00:00:00Z`)),
    /** `minor` is the smallest unit, as the API sends it. The yen has none, the dinar has three digits. */
    money(minor: number, currency: string): string {
      const format = new Intl.NumberFormat(locale, { style: "currency", currency });
      return format.format(minor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
    },
    /** What a person typed, "1.234,5" or "1,234.5"; null when it is not a number in this locale. */
    parseNumber(typed: string): number | null {
      const latin = [...typed.trim()].map((c) => (digits.includes(c) ? String(digits.indexOf(c)) : c)).join("");
      const [whole = "", fraction, ...rest] = latin.split(symbol("decimal"));
      const groups = whole.replace(/^[-\u2212]/, "").split(/\s/.test(symbol("group")) ? /\s/ : symbol("group"));
      const grouped = groups.length === 1 || (/^\d{1,3}$/.test(groups[0]!) && groups.slice(1).every((g) => /^\d{2,3}$/.test(g)) && groups.at(-1)!.length === 3);
      if (rest.length || !grouped || !/^\d+$/.test(groups.join("")) || (fraction !== undefined && !/^\d+$/.test(fraction))) return null;
      return Number(`${/^[-\u2212]/.test(whole) ? "-" : ""}${groups.join("")}.${fraction ?? 0}`);
    },
    compare: new Intl.Collator(locale, { numeric: true }).compare,
    /** Search as people type: "I" becomes "ı" in Turkish and "i" elsewhere. */
    contains: (text: string, typed: string) => text.toLocaleLowerCase(locale).includes(typed.toLocaleLowerCase(locale)),
  };
}
