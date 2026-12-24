import { defineConfig } from "mygo-cli";

export default defineConfig({
  name: "Seedown",
  identifier: "dev.seedown.app",
  version: "0.1.0",
  icon: "resources/icon.png",
  // `mygo dev` runs devCommand and loads devUrl; `mygo build` runs
  // buildCommand and embeds frontendDist into the app.
  devUrl: "http://localhost:5173",
  devCommand: "pnpm run dev:web",
  buildCommand: "pnpm run build:web",
  frontendDist: "dist",
  bindings: "src/mygo.ts",
  out: "build",
  // Files opened from the file manager reach App.OnOpenFile.
  fileAssociations: [
    {
      ext: ["md", "markdown"],
      name: "Markdown Document",
      mimeType: "text/markdown",
    },
    {
      ext: ["txt"],
      name: "Text Document",
      mimeType: "text/plain",
    },
  ],
});
