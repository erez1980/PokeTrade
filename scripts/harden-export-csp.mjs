// Next static exports contain per-page inline hydration scripts. Replace their
// permissive CSP with exact hashes after generation, without changing the scripts.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "out");

async function* htmlFiles(dir) {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, item.name);
    if (item.isDirectory()) yield* htmlFiles(p);
    else if (item.isFile() && item.name.endsWith(".html")) yield p;
  }
}

let count = 0;
for await (const file of htmlFiles(root)) {
  let html = await readFile(file, "utf8");
  const hashes = new Set();
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/(?:^|\s)src\s*=/.test(attrs)) continue;
    // Hash the exact serialized bytes; browser HTML parsing does not decode entities in scripts.
    hashes.add(`&#x27;sha256-${createHash("sha256").update(body).digest("base64")}&#x27;`);
  }
  if (!hashes.size) throw new Error(`No inline scripts found in ${path.relative(root, file)}`);
  const meta = /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)("\s*\/?>)/i;
  const match = html.match(meta);
  if (!match || !match[2].includes("&#x27;unsafe-inline&#x27;")) {
    throw new Error(`Missing expected CSP for ${path.relative(root, file)}`);
  }
  const csp = match[2].replace("script-src &#x27;self&#x27; &#x27;unsafe-inline&#x27;", `script-src &#x27;self&#x27; ${[...hashes].join(" ")}`);
  if (csp === match[2]) throw new Error(`Could not replace script-src in ${file}`);
  html = html.replace(meta, (_, start, _old, end) => start + csp + end);
  await writeFile(file, html);
  count++;
}
if (!count) throw new Error(`No exported HTML in ${root}`);
console.log(`Hardened script CSP in ${count} exported HTML files`);
