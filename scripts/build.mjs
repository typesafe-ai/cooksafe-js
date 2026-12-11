// Compiles src/ into dist/: JavaScript and declarations. Deletes dist/ first, so nothing from an
// earlier build is left behind. Run from anywhere: `node scripts/build.mjs`.

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DIST = join(ROOT, "dist");
const TSC = join(ROOT, "node_modules", ".bin", "tsc");

if (!existsSync(TSC)) {
  console.error(`build: ${TSC} does not exist; run npm ci first`);
  process.exit(1);
}

rmSync(DIST, { recursive: true, force: true });
execFileSync(TSC, ["-p", "tsconfig.build.json"], { cwd: ROOT, stdio: "inherit" });

// The compiler rewrites "./x.ts" to "./x.js" in the JavaScript it emits and leaves the
// declarations alone, so do the same for them.
for (const file of readdirSync(DIST).filter((f) => f.endsWith(".d.ts"))) {
  const path = join(DIST, file);
  writeFileSync(path, readFileSync(path, "utf8").replace(/(from\s+["']\.\.?\/[^"']+)\.ts(["'])/g, "$1.js$2"));
}
