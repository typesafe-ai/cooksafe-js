import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cacheKey, canonical, nullPaths, toJsonValue } from "../src/index.ts";

const FIXTURE = new URL("./fixtures/cache_keys.json", import.meta.url);
const CASES: { name: string; arguments: Record<string, unknown>; canonical: string; key: string }[] =
  JSON.parse(readFileSync(FIXTURE, "utf8"));

test("every fixture case gives the fixture's canonical text and key", () => {
  assert.ok(CASES.length > 0);
  for (const c of CASES) {
    assert.equal(canonical(c.name, c.arguments), c.canonical);
    assert.equal(cacheKey(c.name, c.arguments), c.key);
  }
});

test("the last fixture case is the plain object without its unset field", () => {
  const last = CASES[CASES.length - 1]!;
  assert.deepEqual(last.arguments, { m: { id: "r" } });
  assert.equal(cacheKey("ask", { m: { id: "r" } }), last.key);
});

test("an integer beyond 2^53 - 1 throws a TypeError naming the parameter", () => {
  for (const n of [2 ** 53, -(2 ** 53), 2 ** 60]) {
    assert.throws(() => cacheKey("ask", { n }), (e) => e instanceof TypeError && /^ask\(n\)/.test(e.message));
  }
  cacheKey("ask", { n: 2 ** 53 - 1 });
  cacheKey("ask", { n: -(2 ** 53) + 1 });
});

test("undefined, a Date, a Map, a function and a bigint each throw a TypeError naming the parameter", () => {
  class Thing {}
  const bad = [undefined, new Date(), new Map(), () => 1, 10n, new Thing(), Number.NaN, Infinity, { deep: [undefined] }];
  for (const v of bad) {
    assert.throws(() => cacheKey("ask", { relation: v }), (e) => e instanceof TypeError && /^ask\(relation\)/.test(e.message));
  }
  assert.throws(() => toJsonValue(undefined, "f(x)"), /^TypeError: f\(x\)/);
});

test("a lone surrogate throws a TypeError naming the parameter", () => {
  assert.throws(() => cacheKey("ask", { text: "\ud800" }), (e) => e instanceof TypeError && /^ask\(text\)/.test(e.message));
  assert.throws(() => cacheKey("ask", { text: { "\ud800": 1 } }), (e) => e instanceof TypeError && /^ask\(text\)/.test(e.message));
  cacheKey("ask", { text: "😀" });
});

test("an object with a null field and the same object without it give different keys", () => {
  assert.notEqual(
    cacheKey("ask", { relation: { id: "r", hint: null } }),
    cacheKey("ask", { relation: { id: "r" } }),
  );
});

test("nullPaths lists nested nulls by path and is empty when there are none", () => {
  const args = { relation: { criteria: [{ hint: "x" }, { hint: null }] }, top: null, ok: [1, { a: 2 }] };
  assert.deepEqual(nullPaths(args), ["relation.criteria[1].hint", "top"]);
  assert.deepEqual(nullPaths({ a: 1, b: [1, "x"] }), []);
});
