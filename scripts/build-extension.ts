// Builds the browser extension into extension/dist.
//
//   bun run ext:build                 → talks to the live site
//   bun run ext:build --dev           → talks to http://localhost:3005
//   bun run ext:build --zip           → also writes extension/fitcheck-extension.zip for the store
//
// --test (used by the e2e test) also grants the dev site's pages, so a
// test can drive the popup without a real click on the toolbar.

import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const args = new Set(process.argv.slice(2));
const test = args.has("--test");
const dev = args.has("--dev") || test;
const origin = dev
  ? "http://localhost:3005"
  : (process.env.FITCHECK_ORIGIN ?? "https://fitcheck-psi-three.vercel.app");

const root = join(import.meta.dir, "..", "extension");
const out = join(root, test ? "dist-test" : "dist");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const result = await Bun.build({
  entrypoints: [join(root, "src/popup.ts"), join(root, "src/background.ts")],
  outdir: out,
  target: "browser",
  format: "esm",
  define: { __FITCHECK_ORIGIN__: JSON.stringify(origin) },
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
if (test) manifest.host_permissions = [`${origin}/*`];
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
cpSync(join(root, "popup.html"), join(out, "popup.html"));
cpSync(join(root, "icons"), join(out, "icons"), { recursive: true });

if (args.has("--zip")) {
  const zip = join(root, "fitcheck-extension.zip");
  rmSync(zip, { force: true });
  const done = Bun.spawnSync(["zip", "-qr", zip, "."], { cwd: out });
  if (done.exitCode !== 0) throw new Error("zip failed");
  console.log(`zip: ${zip}`);
}
console.log(`extension built for ${origin}: ${out}`);
