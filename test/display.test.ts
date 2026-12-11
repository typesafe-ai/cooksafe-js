import assert from "node:assert/strict";
import { test } from "node:test";
import { display, markdown, Markdown } from "../src/index.ts";

function capture(run: () => void): string {
  const lines: string[] = [];
  const log = console.log;
  console.log = (...parts: unknown[]) => void lines.push(parts.join(" "));
  try {
    run();
  } finally {
    console.log = log;
  }
  return lines.join("\n");
}

test("display prints the marked block under COOKSAFE_RENDER=1 and plain text otherwise", () => {
  const saved = process.env.COOKSAFE_RENDER;
  try {
    delete process.env.COOKSAFE_RENDER;
    assert.equal(capture(() => display(markdown("**hi**"))), "**hi**");
    assert.equal(capture(() => display("plain")), "plain");
    process.env.COOKSAFE_RENDER = "1";
    assert.equal(capture(() => display(markdown("**hi**"))), "\x1ecooksafe:markdown:begin\n**hi**\n\x1ecooksafe:markdown:end");
    assert.equal(capture(() => display("plain")), "plain");
  } finally {
    if (saved === undefined) delete process.env.COOKSAFE_RENDER;
    else process.env.COOKSAFE_RENDER = saved;
  }
  assert.ok(markdown("x") instanceof Markdown);
});
