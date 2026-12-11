import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { jsonText } from "../src/json_text.ts";

const FIXTURE = new URL("./fixtures/json_text.json", import.meta.url);
const CASES: { value: unknown; indented: string; compact: string }[] = JSON.parse(readFileSync(FIXTURE, "utf8"));

test("every fixture case matches the fixture's text, indented and compact", () => {
  assert.ok(CASES.length > 0);
  for (const c of CASES) {
    assert.equal(jsonText(c.value, { indent: 2 }), c.indented);
    assert.equal(jsonText(c.value, { indent: null }), c.compact);
    assert.equal(jsonText(c.value), c.compact);
  }
});

test("ensureAscii false keeps non-ASCII text, and ensureAscii true writes lower-case escapes with surrogate pairs", () => {
  assert.equal(jsonText("é😀"), '"\\u00e9\\ud83d\\ude00"');
  assert.equal(jsonText("é😀", { ensureAscii: false }), '"é😀"');
  assert.equal(jsonText("\x7f", { ensureAscii: false }), '"\x7f"');
  assert.equal(jsonText("\x01", { ensureAscii: false }), '"\\u0001"');
});

test("an integer-valued number is written without a decimal point", () => {
  assert.equal(jsonText(1), "1");
  assert.equal(jsonText(JSON.parse("1.0")), "1");
  assert.equal(jsonText(-3), "-3");
});
