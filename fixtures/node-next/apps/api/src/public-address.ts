import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

const special4 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24],
  ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) special4.addSubnet(net, bits, "ipv4");
// Public IPv6 is inside 2000::/3. Teredo and 6to4 there can carry a private IPv4 address.
const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const special6 = new BlockList();
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) special6.addSubnet(net, bits, "ipv6");

export function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) return !special4.check(address, "ipv4");
  return isIP(address) === 6 && global6.check(address, "ipv6") && !special6.check(address, "ipv6");
}

/** Resolves and checks in one step, so the connection uses exactly the addresses that were checked. */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, found) => {
    if (error) return callback(error, "", 0);
    if (found.length === 0 || !found.every((a) => isPublicAddress(a.address))) return callback(new Error("not a public address"), "", 0);
    if (options.all) callback(null, found);
    else callback(null, found[0]!.address, found[0]!.family);
  });
};

/** Sends one webhook and returns the status. Redirects are not followed; the response body is thrown away. */
export function sendWebhook(address: string, headers: Record<string, string>, rawBody: Uint8Array): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = new URL(address);
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("not an https address");
    // For an address instead of a name Node never calls lookup.
    if (isIP(host) && !isPublicAddress(host)) throw new Error("not a public address");
    const outgoing = request(
      url,
      { method: "POST", agent: false, lookup: publicLookup, signal: AbortSignal.timeout(10_000), headers: { "content-type": "application/json", ...headers } },
      (response) => {
        resolve(response.statusCode ?? 0);
        response.destroy();
      },
    );
    outgoing.on("error", reject);
    outgoing.end(rawBody);
  });
}
