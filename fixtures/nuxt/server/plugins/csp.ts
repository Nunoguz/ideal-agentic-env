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
