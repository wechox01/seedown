import { defineConfig } from "mygo-cli";

export default defineConfig({
  name: "Seedown",
  identifier: "dev.seedown.app",
  version: "0.1.0",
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
  // Phones: `mygo dev -platform ios` and `-platform android` run the app on a
  // simulator, an emulator or a device (`mygo devices` lists them, and
  // `mygo doctor` tells what is missing). What devices and stores need:
  // ios: { team: "ABCDE12345", infoPlist: { NSCameraUsageDescription: "Scan receipts." } },
  // android: { keystore: "upload.jks", keyAlias: "upload", permissions: ["CAMERA"] },
});
