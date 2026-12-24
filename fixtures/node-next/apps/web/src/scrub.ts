// What leaves the browser with an error report.
const RULES: [RegExp, string][] = [
  [/\b(?:Bearer|Basic)\s+[\w.~+/=-]+/gi, "[credential]"],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[token]"],
  [/[\w.+-]+(?:@|%40)[\w-]+\.[\w.-]+/gi, "[email]"],
  [/((?:https?:\/)?\/[^\s?#"']+)[?#][^\s"']*/g, "$1"], // a query may hold a search, a name or a token
  [/\b\d(?:[ -]?\d){8,18}\b/g, "[number]"], // a phone, card or account number
];
const DROP = /^(password|token|secret|authorization|cookie|cookies|email|phone|body|data|query_string|headers|extra)$/i;

// The app's own identifiers. A release may look like an email (`web@1.0.0`), and without it the server cannot match a
// report with its source maps. `sdkProcessingMetadata` is not sent; the SDK takes the release for the message's header from it.
const KEEP = /^(release|dist|event_id|debug_meta|sdk|modules|sdkProcessingMetadata)$/;

export const scrubText = (text: string) => RULES.reduce((t, [re, to]) => t.replace(re, to), text);

/** A copy of a report without personal data: known keys are dropped, every other text is cleaned. */
export function scrub<T>(value: T, depth = 0): T {
  if (typeof value === "string") return scrubText(value) as T;
  if (value === null || typeof value !== "object" || depth > 12) return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1)) as T;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !DROP.test(k)).map(([k, v]) => [k, depth === 0 && KEEP.test(k) ? v : scrub(v, depth + 1)])) as T;
}
