import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    // The same physics in two packages. "-compat" carries its WebAssembly as text and runs in Node, where the tests are. The browser
    // gets the other one: a quarter less to download, and nothing to decode before it can start.
    alias: { "@dimforge/rapier3d-compat": "@dimforge/rapier3d" },
  },
});
