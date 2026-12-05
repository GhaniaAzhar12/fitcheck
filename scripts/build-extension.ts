// Builds the browser extension.
//
//   bun run ext:build                 → Chrome, for the live site, into extension/dist
//   bun run ext:build --firefox       → Firefox, into extension/dist-firefox
//   bun run ext:build --dev           → talks to http://localhost:3005
//   bun run ext:build --zip           → also writes the zip to upload to the store
//
// --test (used by the e2e test) builds for the dev site into dist-test.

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
const firefox = args.has("--firefox");
const dev = args.has("--dev") || test;
const origin = dev
  ? "http://localhost:3005"
  : (process.env.FITCHECK_ORIGIN ?? "https://fitcheck-psi-three.vercel.app");

const root = join(import.meta.dir, "..", "extension");
const out = join(root, test ? "dist-test" : firefox ? "dist-firefox" : "dist");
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
// Fitcheck's own site only, to ask whether a job is saved (with the
// person's sign-in). Never job sites: those are read via activeTab.
manifest.host_permissions = [`${origin}/*`];
if (firefox) {
  // Firefox runs MV3 background code as an event page, not a service worker.
  manifest.background = { scripts: ["background.js"], type: "module" };
  manifest.browser_specific_settings = {
    gecko: {
      id: "send-to-fitcheck@fitcheckhq",
      // 128+: site access asked for at install is granted at install.
      strict_min_version: "128.0",
      // What leaves the browser: the job page's text when you send it, and
      // a fingerprint of its link to find jobs you've saved.
      data_collection_permissions: {
        required: ["websiteContent", "browsingActivity"],
      },
    },
  };
}
writeFileSync(join(out, "manifest.json"), JSON.stringify(manifest, null, 2));
cpSync(join(root, "popup.html"), join(out, "popup.html"));
cpSync(join(root, "icons"), join(out, "icons"), { recursive: true });

if (args.has("--zip")) {
  const zip = join(
    root,
    firefox ? "fitcheck-extension-firefox.zip" : "fitcheck-extension.zip",
  );
  rmSync(zip, { force: true });
  const done = Bun.spawnSync(["zip", "-qr", zip, "."], { cwd: out });
  if (done.exitCode !== 0) throw new Error("zip failed");
  console.log(`zip: ${zip}`);
}
console.log(
  `${firefox ? "Firefox" : "Chrome"} extension built for ${origin}: ${out}`,
);
