// A Vite plugin for the mobile app: the whole game as one HTML file. The app then needs no server, no network and no access to files.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Plugin, UserConfig } from "vite";

// Nothing is loaded from anywhere. WebAssembly is for the physics, blob: for the workers that unpack textures, and 'unsafe-eval' for
// those workers too: three's Basis transcoder makes functions out of text. A game without KTX2 textures uses 'wasm-unsafe-eval'.
const POLICY = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; connect-src data: blob:; media-src data: blob:; font-src data:";

/** Everything in one piece of code, pictures and models as text inside it. */
export const oneFileBuild: UserConfig["build"] = { assetsInlineLimit: () => true, cssCodeSplit: false, modulePreload: false, rolldownOptions: { output: { codeSplitting: false } } };

/** Writes game.html and the recordings into `to`, and nothing into dist. */
export const oneFile = (to: string): Plugin => ({
  name: "one-file",
  enforce: "post",
  generateBundle: {
    order: "post", // Vite itself still replaces marks in the code in this phase
    handler(_, bundle) {
      const files = Object.values(bundle);
      const page = files.find((f) => f.fileName === "index.html");
      if (page?.type !== "asset") return this.error("no index.html");
      // In a page the text "</script" ends the script, wherever it stands.
      const code = files.flatMap((f) => (f.type === "chunk" ? f.code.replaceAll("</script", "<\\/script").replaceAll("<!--", "<\\!--") : []));
      const css = files.flatMap((f) => (f.type === "asset" && f.fileName.endsWith(".css") ? String(f.source) : []));
      const rest = files.filter((f) => f !== page && f.type === "asset" && !f.fileName.endsWith(".css"));
      if (code.length !== 1 || rest.length) return this.error(`not one file: ${files.map((f) => f.fileName).join(", ")}`);
      const html = String(page.source)
        .replace(/<script type="module"[^>]*><\/script>\s*/, "")
        .replace(/<link rel="stylesheet"[^>]*>/, "")
        .replace("<head>", () => `<head>\n    <meta http-equiv="Content-Security-Policy" content="${POLICY}" />\n    <!--app-->\n    <style>${css.join("\n")}</style>`)
        .replace("</body>", () => `<script type="module">${code[0]}</script>\n  </body>`);
      mkdirSync(to, { recursive: true });
      writeFileSync(`${to}/game.html`, html);
      // For the build that measures (app/checks.tsx).
      writeFileSync(`${to}/replays.json`, JSON.stringify(Object.fromEntries(readdirSync("test/replays").map((f) => [f, JSON.parse(readFileSync(`test/replays/${f}`, "utf8"))]))));
      for (const name of Object.keys(bundle)) delete bundle[name];
    },
  },
});
