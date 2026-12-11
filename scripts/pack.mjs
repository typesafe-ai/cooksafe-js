// Builds the package and packs it as npm installs it: package.json, the README, the license and
// the compiled files in dist/. Always builds first, so it never packs a stale dist/.
//
// Run from anywhere: `node scripts/pack.mjs`. Writes exactly one file,
// release/typesafe-ai-cooksafe-<version>.tgz, and prints its path.

import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const RELEASE_DIR = join(ROOT, "release");

const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

execFileSync(process.execPath, [join(ROOT, "scripts", "build.mjs")], { cwd: ROOT, stdio: "inherit" });

rmSync(RELEASE_DIR, { recursive: true, force: true });
mkdirSync(RELEASE_DIR);
const output = execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", RELEASE_DIR], {
  cwd: ROOT,
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
});
const [packed] = JSON.parse(output);
const expected = `typesafe-ai-cooksafe-${version}.tgz`;
const written = readdirSync(RELEASE_DIR);
if (packed?.filename !== expected || written.length !== 1 || written[0] !== expected) {
  throw new Error(`npm pack wrote ${written.join(", ")} (reported ${packed?.filename}); expected only ${expected}`);
}
console.log(join(RELEASE_DIR, expected));
