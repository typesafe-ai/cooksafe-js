import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { cacheKey, createJsonCache } from "../src/index.ts";
import { jsonText } from "../src/json_text.ts";

const PUBLISHED_CACHE = new URL("./fixtures/citation_check_cache.json", import.meta.url);

let dir: string;
let path: string;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cooksafe-js-"));
  path = join(dir, "cache.json");
  for (const k of ["COOKSAFE_REPLAY", "COOKSAFE_READ_KEYS_FILE"]) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

function counting<R>(result: R) {
  const calls: Record<string, unknown>[] = [];
  const fn = async (args: Record<string, unknown>) => {
    calls.push(args);
    return result;
  };
  return { fn, calls };
}

test("a hit returns the stored value and does not call the function", async () => {
  writeFileSync(path, JSON.stringify({ [cacheKey("ask", { x: 1 })]: { answer: 42 } }));
  const { fn, calls } = counting({ answer: 0 });
  const ask = createJsonCache(path)("ask", fn);
  assert.deepEqual(await ask({ x: 1 }), { answer: 42 });
  assert.equal(calls.length, 0);
});

test("a miss under COOKSAFE_REPLAY=1 throws and leaves the file's bytes unchanged", async () => {
  const before = '{"abc": 1}';
  writeFileSync(path, before);
  process.env.COOKSAFE_REPLAY = "1";
  const { fn, calls } = counting(1);
  const ask = createJsonCache(path)("ask", fn);
  await assert.rejects(
    ask({ x: 1 }),
    new Error(
      `cache miss for 'ask' in ${resolve(path)} with COOKSAFE_REPLAY=1 -- refusing to make a live call (unset COOKSAFE_REPLAY to allow it)`,
    ),
  );
  assert.equal(calls.length, 0);
  assert.equal(readFileSync(path, "utf8"), before);
});

test("a replay miss whose arguments hold null names the paths on a second line; one without null has no second line", async () => {
  process.env.COOKSAFE_REPLAY = "1";
  const ask = createJsonCache(path)("ask", counting(1).fn);
  await assert.rejects(ask({ relation: { criteria: [{ hint: "a" }, { hint: null }] }, top: null }), (e: Error) => {
    const lines = e.message.split("\n");
    assert.equal(lines.length, 2);
    assert.equal(
      lines[1],
      "arguments hold null at relation.criteria[1].hint, top; null is a value and part of the key, so leave an unset field out",
    );
    return true;
  });
  await assert.rejects(ask({ x: 1 }), (e: Error) => !e.message.includes("\n"));
});

test("a miss without replay calls the function once and writes the entry", async () => {
  const { fn, calls } = counting({ ok: true });
  const ask = createJsonCache(path)("ask", fn);
  assert.deepEqual(await ask({ x: 1 }), { ok: true });
  assert.deepEqual(await ask({ x: 1 }), { ok: true });
  assert.equal(calls.length, 1);
  assert.equal(readFileSync(path, "utf8"), JSON.stringify({ [cacheKey("ask", { x: 1 })]: { ok: true } }, null, 2));
});

async function append(text: string | null, options?: { indent?: number | null }): Promise<string> {
  if (text !== null) writeFileSync(path, text);
  const ask = createJsonCache(path, options)("ask", async () => ({ n: 1.5 }));
  await ask({ never: "seen before" });
  return readFileSync(path, "utf8");
}
const NEW_KEY = cacheKey("ask", { never: "seen before" });

test("adding to a published cache file keeps every original byte and adds the new entry", async () => {
  copyFileSync(PUBLISHED_CACHE, path);
  const before = readFileSync(path, "utf8");
  const after = await append(null);
  assert.ok(before.endsWith("\n}"));
  assert.ok(after.startsWith(before.slice(0, -2)));
  assert.equal(after, before.slice(0, -2) + `,\n  "${NEW_KEY}": {\n    "n": 1.5\n  }\n}`);
  assert.deepEqual(JSON.parse(after), { ...JSON.parse(before), [NEW_KEY]: { n: 1.5 } });
});

test("integral floats and integer-like keys in loaded entries keep their bytes after an append", async () => {
  const before = '{\n  "abc": {\n    "p": 1.0,\n    "q": 0.0,\n    "m": {\n      "10": 1.0,\n      "2": 0.0\n    }\n  }\n}';
  const after = await append(before);
  assert.ok(after.startsWith(before.slice(0, -2)));
  assert.ok(after.includes('"10": 1.0,\n      "2": 0.0'));
});

test("a fresh file with two new entries equals jsonText of them, sorted", async () => {
  const ask = createJsonCache(path)("ask", async (args: Record<string, unknown>) => ({ v: args.v }));
  await ask({ v: "b" });
  await ask({ v: "a" });
  const entries: Record<string, unknown> = {
    [cacheKey("ask", { v: "b" })]: { v: "b" },
    [cacheKey("ask", { v: "a" })]: { v: "a" },
  };
  const sorted = Object.fromEntries(Object.entries(entries).sort(([x], [y]) => (x < y ? -1 : 1)));
  assert.equal(readFileSync(path, "utf8"), jsonText(sorted, { indent: 2 }));
});

test("an empty file, a {} file, a compact file and a file with a trailing newline each append correctly", async () => {
  const entry = { [NEW_KEY]: { n: 1.5 } };
  assert.equal(await append(""), jsonText(entry, { indent: 2 }));
  assert.equal(await append("{}"), jsonText(entry, { indent: 2 }));
  assert.equal(await append("{}", { indent: null }), jsonText(entry, { indent: null }));
  const compact = '{"abc": {"p": 1.0}}';
  assert.equal(await append(compact, { indent: null }), `{"abc": {"p": 1.0}, "${NEW_KEY}": {"n": 1.5}}`);
  const nl = '{\n  "abc": 1.0\n}\n';
  assert.equal(await append(nl), `{\n  "abc": 1.0,\n  "${NEW_KEY}": {\n    "n": 1.5\n  }\n}\n`);
});

test("a hit or a replay miss writes nothing, and a file that is not a JSON object throws naming the path", async () => {
  const text = '{"abc": 1.0}';
  writeFileSync(path, text);
  process.env.COOKSAFE_REPLAY = "1";
  await createJsonCache(path)("ask", counting(1).fn)({ x: 1 }).catch(() => undefined);
  assert.equal(readFileSync(path, "utf8"), text);
  delete process.env.COOKSAFE_REPLAY;
  for (const bad of ["[1]", "3", "not json"]) {
    writeFileSync(path, bad);
    assert.throws(() => createJsonCache(path), (e: Error) => e.message.includes(resolve(path)));
  }
});

test("new keys follow the loaded ones in sorted order", async () => {
  const loaded = { zzz: 1, aaa: 2 };
  writeFileSync(path, JSON.stringify(loaded, null, 2));
  const ask = createJsonCache(path)("ask", async (args: Record<string, unknown>) => args.v);
  await ask({ v: "b" });
  await ask({ v: "a" });
  await ask({ v: "c" });
  const keys = Object.keys(JSON.parse(readFileSync(path, "utf8")));
  const fresh = keys.slice(2);
  assert.deepEqual(keys.slice(0, 2), ["zzz", "aaa"]);
  assert.equal(fresh.length, 3);
  assert.deepEqual(fresh, [...fresh].sort());
  assert.ok(!readFileSync(path, "utf8").endsWith("\n"));
});

test("every lookup is appended to COOKSAFE_READ_KEYS_FILE", async () => {
  const log = join(dir, "reads.txt");
  writeFileSync(log, "");
  process.env.COOKSAFE_READ_KEYS_FILE = log;
  const ask = createJsonCache(path)("ask", counting(1).fn);
  await ask({ x: 1 });
  await ask({ x: 1 });
  await ask({ x: 2 });
  const key = (x: number) => cacheKey("ask", { x });
  assert.equal(readFileSync(log, "utf8"), `${resolve(path)}\t${key(1)}\n${resolve(path)}\t${key(1)}\n${resolve(path)}\t${key(2)}\n`);
});

test("a hit returns a copy the caller can change without changing the cache", async () => {
  const ask = createJsonCache(path)("ask", async () => ({ list: [1, 2] }));
  const first = (await ask({})) as { list: number[] };
  first.list.push(3);
  assert.deepEqual(await ask({}), { list: [1, 2] });
});

test("two functions share one file without sharing keys", async () => {
  const cache = createJsonCache(path);
  const a = cache("a", async () => "from a");
  const b = cache("b", async () => "from b");
  assert.equal(await a({}), "from a");
  assert.equal(await b({}), "from b");
  assert.equal(Object.keys(JSON.parse(readFileSync(path, "utf8"))).length, 2);
});

test("a live call returns what a replay returns: a Date comes back as its JSON string", async () => {
  const when = new Date("2026-01-02T03:04:05.000Z");
  const ask = createJsonCache(path)("ask", counting({ when }).fn);
  const live = await ask({ x: 1 });
  assert.deepEqual(live, { when: "2026-01-02T03:04:05.000Z" });
  assert.deepEqual(await createJsonCache(path)("ask", counting(null).fn)({ x: 1 }), live);
});

test("an undefined result throws a clear error and leaves the cache able to write the next call", async () => {
  const cache = createJsonCache(path);
  const bad = cache("bad", async () => undefined);
  await assert.rejects(bad({ x: 1 }), /bad.*undefined/);
  const good = cache("good", counting({ ok: true }).fn);
  assert.deepEqual(await good({ x: 1 }), { ok: true });
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { [cacheKey("good", { x: 1 })]: { ok: true } });
});

test("a NaN or infinite number in a result throws, and nothing is stored", async () => {
  const cache = createJsonCache(path);
  for (const bad of [NaN, Infinity, { v: -Infinity }, [NaN]]) {
    await assert.rejects(cache("bad", async () => bad)({ x: 1 }), /bad.*not a JSON number/);
  }
  await assert.rejects(cache("bad", async () => () => 1)({ x: 1 }), /bad.*function/);
  assert.equal(existsSync(path), false);
  assert.deepEqual(await cache("good", counting(1.5).fn)({ x: 1 }), 1.5);
});
