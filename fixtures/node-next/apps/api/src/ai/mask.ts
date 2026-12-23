const PATTERNS: [string, RegExp][] = [
  ["EMAIL", /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu],
  ["IBAN", /\b[A-Z]{2}\d{2}(?: ?[A-Z\d]{4}){2,7}(?: ?[A-Z\d]{1,3})?\b/g],
  ["NUMBER", /(?<![\w-])\+?\(?\d(?:[ ().-]{0,2}\d){9,18}(?![\w-])/g], // phone, card and identity numbers: ten digits or more
];

/** Replaces addresses and long numbers before a text goes to a provider. It does not find names: do not send what the task does not need. */
export function mask(text: string) {
  const values = new Map<string, string>();
  let masked = text;
  for (const [kind, pattern] of PATTERNS)
    masked = masked.replace(pattern, (value) => {
      const known = [...values].find(([, v]) => v === value)?.[0];
      const placeholder = known ?? `[${kind}_${values.size + 1}]`;
      values.set(placeholder, value);
      return placeholder;
    });
  /** Puts the values back, for the same user only. */
  const restore = (answer: string) => answer.replace(/\[(?:EMAIL|IBAN|NUMBER)_\d+\]/g, (p) => values.get(p) ?? p);
  return { text: masked, restore };
}
