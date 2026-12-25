import { defineConfig } from "vite";
import { oneFile, oneFileBuild } from "./tools/one-file.ts";

export default defineConfig(({ mode }) =>
  mode === "app"
    ? { plugins: [oneFile("app/assets")], build: oneFileBuild }
    : {
        // The same physics in two packages. "-compat" carries its WebAssembly as text: for Node, where the tests are, and for the one file
        // of the app. A website gets the other one: a quarter less to download, and nothing to decode before it can start.
        resolve: { alias: { "@dimforge/rapier3d-compat": "@dimforge/rapier3d" } },
      },
);
