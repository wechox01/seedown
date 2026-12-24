import { defineConfig, type Plugin } from "vite";

/**
 * katexWoff2Only drops the woff and ttf fallback sources from KaTeX's
 * stylesheet. Every supported webview loads woff2, and dropping the
 * fallbacks removes most of the KaTeX font files from the build.
 */
function katexWoff2Only(): Plugin {
  return {
    name: "katex-woff2-only",
    enforce: "pre",
    transform(code, id) {
      if (!id.includes("katex.min.css")) return null;
      const stripped = code.replace(
        /,url\([^)]*\.woff\) format\("woff"\),url\([^)]*\.ttf\) format\("truetype"\)/g,
        "",
      );
      if (stripped === code) {
        if (code.includes("@font-face") && /\.woff\)/.test(code)) {
          this.warn("KaTeX font fallbacks did not match; update katexWoff2Only.");
        }
        return null;
      }
      return { code: stripped, map: null };
    },
  };
}

export default defineConfig({
  plugins: [katexWoff2Only()],
  server: {
    // The app loads this address during `mygo dev` (devUrl in mygo.config.ts).
    port: 5173,
    strictPort: true,
    // The development app and the packaged builds are not the page's.
    watch: { ignored: ["**/.mygo/**", "**/build/**"] },
  },
  build: {
    target: "es2022",
    // The editor chunk sits just under this; the preview loads on demand.
    chunkSizeWarningLimit: 600,
  },
});
