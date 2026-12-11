// Checks the tarball that pack.mjs writes, installed the way a user installs it: its file list,
// then an import, a cache write and replay, a playground link and a type check in an empty
// project. Run from anywhere: `node scripts/test-tarball.mjs`. Exits non-zero on any failure.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const { name, version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const TARBALL = join(ROOT, "release", `typesafe-ai-cooksafe-${version}.tgz`);
const TSC = join(ROOT, "node_modules", ".bin", "tsc");

// Exactly what the tarball holds: package.json, the README, the license, and the JavaScript and
// declarations compiled from each source file.
const EXPECTED_FILES = [
  "package.json",
  "README.md",
  "LICENSE",
  ...readdirSync(join(ROOT, "src"))
    .filter((f) => f.endsWith(".ts"))
    .flatMap((f) => [`dist/${f.slice(0, -3)}.js`, `dist/${f.slice(0, -3)}.d.ts`]),
].sort();

// The link the source builds for these arguments.
const LINK =
  "https://console.typesafe.ai/playground#share/N4IgJg9gxgrgtgUwHYBcAqCAeKQC4AEIwAOiIgM7kCGA5gqQaQOoAWCATgvgJbn5wBPfBHZgOAflIBfEABpCAB3YQ4ClOQzY8hEiE4AzGEjAN8ulAIX1tpJBBgAbUvNLck5FOxhQU3CO9NSABEIBD4UNnxYDxUOfCpyAGt8fRF4-AMjMEkQKRl5ECoFbgA1DnI-JG0QADcARlygA";

// Runs in the installed project under plain node, so it sees only what the tarball ships.
const CHECK = `
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createJsonCache, makePlaygroundLink } from ${JSON.stringify(name)};

const path = new URL("./check_cache.json", import.meta.url).pathname;
let calls = 0;
const ask = createJsonCache(path)("ask", async (args) => {
  calls += 1;
  return { answer: args.model.length };
});
assert.deepEqual(await ask({ model: "jev-latest" }), { answer: 10 });
assert.equal(calls, 1);
const written = readFileSync(path, "utf8");

process.env.COOKSAFE_REPLAY = "1";
const replay = createJsonCache(path)("ask", async () => {
  throw new Error("a replay called the function");
});
assert.deepEqual(await replay({ model: "jev-latest" }), { answer: 10 });
await assert.rejects(replay({ model: "jev-other" }), /cache miss for 'ask'/);
assert.equal(readFileSync(path, "utf8"), written);

const link = makePlaygroundLink({
  state: { message: "Where is my order?" },
  questions: { refund: { type: "noul", instructions: "Does the customer ask for a refund?" } },
});
assert.equal(link, ${JSON.stringify(LINK)});
`;

// Type-checks a consumer against the shipped declarations, the package's own dependencies
// included (skipLibCheck is off).
const CONSUMER = `import { createJsonCache, makePlaygroundLink, type JsonCache } from ${JSON.stringify(name)};
const cache: JsonCache = createJsonCache("cache.json");
const link: string = makePlaygroundLink({ state: "text", questions: {} });
// @ts-expect-error A link is a string; this line compiles only if the declarations lost their types.
const wrong: number = makePlaygroundLink({ state: "text", questions: {} });
void cache;
void link;
void wrong;
`;

const TSCONFIG = {
  compilerOptions: {
    noEmit: true,
    strict: true,
    target: "es2024",
    module: "nodenext",
    moduleResolution: "nodenext",
    skipLibCheck: false,
    types: [],
  },
  files: ["consumer.ts"],
};

class Failure extends Error {}

function fail(message) {
  throw new Failure(message);
}

function run(command, args, cwd, what) {
  try {
    return execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    fail(`${what} failed:\n${error.stdout ?? ""}${error.stderr ?? error.message}`);
  }
}

try {
  if (!existsSync(TARBALL)) fail(`${TARBALL} does not exist; run node scripts/pack.mjs first`);

  const files = run("tar", ["-tzf", TARBALL], ROOT, "listing the tarball")
    .split("\n")
    .filter((line) => line !== "" && !line.endsWith("/"))
    .map((line) => line.replace(/^package\//, ""))
    .sort();
  const extra = files.filter((f) => !EXPECTED_FILES.includes(f));
  const missing = EXPECTED_FILES.filter((f) => !files.includes(f));
  if (extra.length > 0 || missing.length > 0) {
    fail(`the tarball's files differ from the expected list; extra: ${extra.join(", ") || "none"}; missing: ${missing.join(", ") || "none"}`);
  }

  const project = mkdtempSync(join(tmpdir(), "cooksafe-tarball-"));
  try {
    writeFileSync(join(project, "package.json"), JSON.stringify({ name: "tarball-check", private: true, type: "module" }));
    run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", TARBALL], project, "npm install");
    writeFileSync(join(project, "check.mjs"), CHECK);
    run(process.execPath, ["check.mjs"], project, "the installed package's check");
    if (!existsSync(TSC)) fail(`${TSC} does not exist; run npm ci first`);
    writeFileSync(join(project, "consumer.ts"), CONSUMER);
    writeFileSync(join(project, "tsconfig.json"), JSON.stringify(TSCONFIG));
    run(TSC, ["-p", "tsconfig.json"], project, "type-checking a consumer against the declarations");
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
  console.log(`test-tarball: ${name}@${version} passed (${files.length} files)`);
} catch (error) {
  if (!(error instanceof Failure)) throw error;
  console.error(`test-tarball: ${error.message}`);
  process.exitCode = 1;
}
