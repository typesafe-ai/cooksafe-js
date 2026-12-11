import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import lzString from "lz-string";
import { makePlaygroundLink } from "../src/index.ts";

const FIXTURE = new URL("./fixtures/playground_links.json", import.meta.url);
const CASES: { state: string | Record<string, unknown> | unknown[]; questions: Record<string, unknown>; models?: string[]; link: string }[] =
  JSON.parse(readFileSync(FIXTURE, "utf8"));

test("every fixture case gives the fixture's link", () => {
  assert.equal(CASES.length, 7);
  for (const c of CASES) {
    assert.equal(makePlaygroundLink({ state: c.state, questions: c.questions, models: c.models }), c.link);
  }
});

test("baseUrl replaces the console host", () => {
  const link = makePlaygroundLink({ state: "x", questions: {}, baseUrl: "https://example.test" });
  assert.ok(link.startsWith("https://example.test/playground#share/"));
});

test("a link with an astral character decompresses to the same JSON text", () => {
  const state = { message: "ok \u{1F600} \u2615" };
  const link = makePlaygroundLink({ state, questions: {} });
  const text = lzString.decompressFromEncodedURIComponent(link.split("#share/")[1]!);
  const share = JSON.parse(text);
  assert.deepEqual(JSON.parse(share.documentText), state);
  assert.ok(text.includes("\u{1F600}"));
  assert.equal(lzString.compressToEncodedURIComponent(text), link.split("#share/")[1]);
});

test("an unpaired surrogate is kept as it is", () => {
  const link = makePlaygroundLink({ state: "a \ud800 b", questions: {} });
  assert.ok(
    link.endsWith("N4IgJg9gxgrgtgUwHYBcAqCAeKQC4AEIAhvoAAb+ARiADSEAOAThHHSgM4bZ6HAC+NhInQCWANQQM2wiEm4gAbgEYQvIA"),
  );
});
