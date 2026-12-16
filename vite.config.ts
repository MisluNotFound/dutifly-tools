import { defineConfig, type Connect } from "vite";
import { resolve } from "node:path";
const toolRoute: Connect.NextHandleFunction = (req, _res, next) => {
  req.url = req.url?.replace(
    /^\/tools\/(3-way-match-checker|fba-inbound-discrepancy-checker|shopify-inventory-csv-checker|quickbooks-bank-reconciliation-checker)(?=\?|$)/,
    "/tools/$1/",
  );
  next();
};
export default defineConfig({
  plugins: [
    {
      name: "local-only-policy",
      configureServer(s) {
        s.middlewares.use(toolRoute);
      },
      configurePreviewServer(s) {
        s.middlewares.use(toolRoute);
      },
      transformIndexHtml(html, ctx) {
        return html.replace(
          "<!--policy-->",
          `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'${ctx.server ? " 'unsafe-inline'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src ${ctx.server ? "'self' ws://localhost:* ws://127.0.0.1:*" : "'none'"}; object-src 'none'; base-uri 'none'; form-action 'none'">`,
        );
      },
    },
  ],
  build: {
    target: "es2022",
    rollupOptions: {
      output: { manualChunks: { workbook: ["xlsx"] } },
      input: {
        directory: resolve("index.html"),
        match: resolve("tools/3-way-match-checker/index.html"),
        fba: resolve("tools/fba-inbound-discrepancy-checker/index.html"),
        bank: resolve("tools/quickbooks-bank-reconciliation-checker/index.html"),
        inventory: resolve("tools/shopify-inventory-csv-checker/index.html"),
      },
    },
  },
});
