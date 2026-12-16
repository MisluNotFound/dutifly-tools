// Build a portable, local-only copy for bookkeepers who cannot download from HTTP.
import { build } from "vite";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
const slug = "quickbooks-bank-reconciliation-checker";
const entry = resolve("src/tools/quickbooks-bank/App.tsx");
const bundle = await build({
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    target: "es2022",
    cssCodeSplit: false,
    rollupOptions: {
      input: entry,
      output: { format: "iife", inlineDynamicImports: true },
    },
  },
});
const js = bundle.output
  .find((f) => f.type === "chunk")
  .code.replace(/<\/script/gi, "<\\/script");
const css = bundle.output.find((f) => f.fileName.endsWith(".css")).source;
const hash = createHash("sha256").update(js).digest("base64");
const html = (await readFile("tools/" + slug + "/index.html", "utf8"))
  .replace(
    "<!--policy-->",
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; img-src data:; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style>${css}</style>`,
  )
  .replace(/<link rel="icon".*?\/>/, "")
  .replace(/<script type="module"[^>]*><\/script>/, "")
  .replace('class="brand" href="/"', 'class="brand" href="#"')
  .replace("</body>", () => "<script>" + js + "</script></body>");
await mkdir("dist-offline", { recursive: true });
await writeFile("dist-offline/" + slug + ".html", html);
