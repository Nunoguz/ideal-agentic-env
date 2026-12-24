const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/** For requests that a cookie authenticates. `ownOrigin` comes from the configuration, never from the Host header. */
export function isCrossSiteChange(method: string, headers: Record<string, string | string[] | undefined>, ownOrigin: string): boolean {
  if (SAFE.has(method.toUpperCase())) return false;
  const site = headers["sec-fetch-site"];
  if (site !== undefined) return site !== "same-origin" && site !== "none";
  return headers.origin !== ownOrigin;
}

/** Where to go after sign-in: a path of this site, or the fallback. */
export function safeReturnPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || !/^\/(?![/\\])/.test(value) || /[\u0000-\u0020\\]/.test(value)) return fallback;
  const url = new URL(value, "http://own.invalid");
  // "/..//example.com" becomes "//example.com", which is another site.
  return url.origin === "http://own.invalid" && !url.pathname.startsWith("//") ? url.pathname + url.search : fallback;
}
