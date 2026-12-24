# Headers by framework

Read only the part you need. "Tested" says what this plugin's repository runs in CI; the rest follows the framework's documentation (read 2026-12-24) and must be proven with `header-check` in the project.

## Nuxt (rendered on the server) — tested

`routeRules` can set fixed headers, but Nuxt writes an inline script into every page, so `default-src 'self'` alone breaks it: the page shows and nothing reacts. A Nitro plugin gives every answer its own nonce:

```ts
// server/plugins/csp.ts
const withNonce = (html: string[], nonce: string) => html.map((part) => part.replace(/<script(?=[\s>])/g, `<script nonce="${nonce}"`));

export default defineNitroPlugin((nitro) => {
  // Runs after Nuxt has built the page. These parts hold what Nuxt itself wrote. `body` holds the application's markup and
  // gets no nonce: a script that was injected there must not run.
  nitro.hooks.hook("render:html", (html, { event }) => {
    const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    html.head = withNonce(html.head, nonce);
    html.bodyAppend = withNonce(html.bodyAppend, nonce);
    setResponseHeader(
      event,
      "Content-Security-Policy",
      `default-src 'self'; script-src 'nonce-${nonce}' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
    );
  });
});
```

Keep `nosniff`, the referrer policy and HSTS in `routeRules["/**"].headers`, and give answers that are not pages a policy there too: the plugin replaces it for pages. A prerendered or cached route (`prerender`, `swr`, `isr`) would repeat its nonce: use hashes for it. `useHead` scripts are part of `head`, so whatever puts a script there is trusted: never build one from user input.

## Next.js (App Router)

- **Rendered for each request:** `proxy.ts` makes the nonce, puts the policy on the request and on the response, and Next.js adds the nonce to its own scripts. Pages must be dynamic (`await connection()`), and partial prerendering does not work with it. Development needs `'unsafe-eval'`; production does not.

```ts
// proxy.ts
import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";
  const policy = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev}; style-src 'self' 'nonce-${nonce}'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}
```

- **Static pages:** a nonce would make every page dynamic. The experimental `sri` option of `next.config` keeps static generation. Otherwise compute hashes after the export.
- **`output: "export"`:** Next.js sends no headers at all. Set them in the web server.
- The guide: <https://nextjs.org/docs/app/guides/content-security-policy>.

## A Vite SPA or another static site

The web server sets everything. A plain Vite build has no inline script, so `script-src 'self'` is enough. For inline scripts, write the hashes in the build and fail the build when the server's config does not have them.

- **nginx:** all headers in the `server` block with `always` (without it, error pages lose them). One `add_header` in a `location` drops every inherited one.
- **Caddy:** a `header` block; `?Name` sets a header only when the app did not.

## Fastify and NestJS — tested as an API

`@fastify/helmet` sets the fixed headers and a policy. Its default policy allows inline styles and is made for pages. For an API that only answers JSON:

```ts
await app.register(helmet, { contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } });
```

Register it before the routes. An answer sent through `reply.hijack()` or `reply.raw` skips it.

## ASP.NET Core

A small middleware before static files and endpoints. Use `OnStarting`, so that error pages get the headers too:

```csharp
app.Use((context, next) =>
{
    context.Response.OnStarting(() =>
    {
        var headers = context.Response.Headers;
        headers.XContentTypeOptions = "nosniff";
        headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
        if (string.IsNullOrEmpty(headers.ContentSecurityPolicy)) headers.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'";
        return Task.CompletedTask;
    });
    return next(context);
});
```

`UseHsts()` sends nothing for localhost by default. The static file middleware does not serve folders whose name starts with a dot, so map `/.well-known/security.txt` as an endpoint.

## Spring Security

`nosniff`, `X-Frame-Options: DENY` and HSTS (only over HTTPS) are on by default. Add the policy and the referrer policy:

```java
http.headers(headers -> headers
    .contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'none'; frame-ancestors 'none'"))
    .referrerPolicy(r -> r.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN)));
```

Permit `/.well-known/security.txt` without sign-in. Swagger UI needs a looser policy: give its path a filter chain of its own, outside production.
