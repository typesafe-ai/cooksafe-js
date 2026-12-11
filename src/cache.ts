// Dead-simple JSON-file memoization for cookbook calls.

import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { cacheKey, nullPaths } from "./key.ts";
import { jsonText } from "./json_text.ts";

export type CachedFn<A extends Record<string, unknown>, R> = (args: A) => Promise<R>;
export type JsonCache = <A extends Record<string, unknown>, R>(name: string, fn: CachedFn<A, R>) => CachedFn<A, R>;

const REPLAY_ENV = "COOKSAFE_REPLAY";
const READ_KEYS_ENV = "COOKSAFE_READ_KEYS_FILE";

/**
 * A cache over one JSON file. A cached function takes ONE object of named arguments, with keys
 * in snake_case. The key is the function's name and those arguments.
 */
export function createJsonCache(path: string, options: { indent?: number | null } = {}): JsonCache {
  const absolute = resolve(path);
  const indent = options.indent === undefined ? 2 : options.indent;
  // The original text is kept beside the parsed entries. The parsed entries only serve lookups:
  // a write never re-serialises a loaded entry, so every byte already in the file stays as it was
  // (`1.0` stays `1.0`, keys inside a value keep their order).
  const original = existsSync(absolute) ? readFileSync(absolute, "utf8") : "";
  const blank = original.trim() === "";
  let parsed: unknown = {};
  if (!blank) {
    try {
      parsed = JSON.parse(original);
    } catch {
      parsed = null;
    }
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${absolute} is not a JSON object, so it cannot be used as a cache`);
  }
  const data = parsed as Record<string, unknown>;
  const loadedCount = Object.keys(data).length;
  const fresh: Record<string, unknown> = {};

  // One entry as jsonText writes it inside an object: `\n  "key": value` (or `"key": value`).
  const entryText = (key: string, value: unknown): string => {
    const one = jsonText({ [key]: value }, { indent });
    return indent === null ? one.slice(1, -1) : one.slice(1, one.lastIndexOf("\n}"));
  };

  // The original text with this session's new entries, sorted, put in before the closing brace.
  const write = (): void => {
    const keys = Object.keys(fresh).sort();
    const newEntries = Object.fromEntries(keys.map((k) => [k, fresh[k]]));
    if (blank) {
      writeFileSync(absolute, jsonText(newEntries, { indent }));
      return;
    }
    const close = original.lastIndexOf("}");
    if (loadedCount === 0) {
      // `{}`: nothing to keep but the whitespace around it
      writeFileSync(absolute, original.slice(0, original.indexOf("{")) + jsonText(newEntries, { indent }) + original.slice(close + 1));
      return;
    }
    const head = original.slice(0, close).trimEnd();
    const gap = original.slice(head.length, close);
    const joined = keys.map((k) => (indent === null ? ", " : ",") + entryText(k, fresh[k]));
    writeFileSync(absolute, head + joined.join("") + gap + original.slice(close));
  };

  return (name, fn) =>
    async (args) => {
      const key = cacheKey(name, args);
      const readKeys = process.env[READ_KEYS_ENV];
      if (readKeys) appendFileSync(readKeys, `${absolute}\t${key}\n`);
      if (!(key in data)) {
        if (process.env[REPLAY_ENV] === "1") {
          let message = `cache miss for '${name}' in ${absolute} with ${REPLAY_ENV}=1 -- refusing to make a live call (unset ${REPLAY_ENV} to allow it)`;
          const nulls = nullPaths(args);
          if (nulls.length > 0) {
            message += `\narguments hold null at ${nulls.join(", ")}; null is a value and part of the key, so leave an unset field out`;
          }
          throw new Error(message);
        }
        const live = await fn(args);
        // The value a replay reads back: a Date is its string, a class instance its fields.
        // JSON.stringify would store NaN and Infinity as null, so those are refused.
        const text = JSON.stringify(live, (_field, value: unknown) => {
          if (typeof value === "number" && !Number.isFinite(value)) {
            throw new TypeError(`${name}: the function returned ${value}, which is not a JSON number and cannot be stored in the cache. Return null or a string in its place`);
          }
          return value;
        });
        if (text === undefined) {
          throw new TypeError(`${name}: the function returned ${typeof live}, which cannot be stored as JSON`);
        }
        const result: unknown = JSON.parse(text);
        data[key] = result;
        fresh[key] = result;
        try {
          write();
        } catch (error) {
          delete data[key];
          delete fresh[key];
          throw error;
        }
      }
      // a deep copy, so callers can change a result without changing the cache
      return JSON.parse(JSON.stringify(data[key]));
    };
}
