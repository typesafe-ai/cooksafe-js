// The cache key: SHA-256 over the RFC 8785 canonical JSON of a call.

import canonicalize from "canonicalize";
import { createHash } from "node:crypto";

// JavaScript has one number type, so an integer and a float with the same value cannot be told
// apart. A number that is integer-valued, beyond 2^53 - 1 and written out in digits (below 1e21,
// where JavaScript switches to exponent form) may not be the integer the caller wrote, so it is
// rejected. Numbers of 1e21 and above, and non-integer numbers, pass.
const DIGITS_LIMIT = 1e21;

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function checkText(text: string, where: string): void {
  if (!text.isWellFormed()) {
    throw new TypeError(`${where}: ${JSON.stringify(text)} is not valid Unicode text`);
  }
}

/** Convert `value` to plain JSON data, or throw a `TypeError` whose message starts with `where`. */
export function toJsonValue(value: unknown, where: string): unknown {
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "string") {
    checkText(value, where);
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError(`${where}: ${value} is not a JSON number, so it cannot be part of a cache key. Leave the field out, or pass it as a string`);
    if (Number.isInteger(value) && !Number.isSafeInteger(value) && Math.abs(value) < DIGITS_LIMIT) {
      throw new TypeError(`${where}: ${value} is outside the integers JavaScript holds exactly (beyond 2^53 - 1), so its cache key would not be reliable. Pass it as a string`);
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => toJsonValue(item, where));
  if (typeof value === "object" && isPlainObject(value)) {
    const entries = Object.entries(value).map(([key, item]) => {
      checkText(key, where);
      return [key, toJsonValue(item, where)] as const;
    });
    return Object.fromEntries(entries);
  }
  const kind = value === undefined ? "undefined" : typeof value === "object" ? value.constructor?.name ?? "object" : typeof value;
  throw new TypeError(`${where}: ${kind} is not JSON-serialisable`);
}

/** The canonical JSON text of a call to `name` with `args`. */
export function canonical(name: string, args: Record<string, unknown>): string {
  const converted = Object.fromEntries(
    Object.entries(args).map(([key, value]) => [key, toJsonValue(value, `${name}(${key})`)]),
  );
  return canonicalize({ args: converted, name }) as string;
}

/** The SHA-256 hex digest of `canonical(name, args)`. */
export function cacheKey(name: string, args: Record<string, unknown>): string {
  return createHash("sha256").update(canonical(name, args), "utf8").digest("hex");
}

/**
 * Every path in `args` that holds `null`, such as `relation.criteria[1].hint`.
 * `null` is a value and stays in the key, so a replay miss names these paths.
 */
export function nullPaths(args: Record<string, unknown>): string[] {
  const found: string[] = [];
  const walk = (value: unknown, path: string): void => {
    if (value === null) found.push(path);
    else if (Array.isArray(value)) value.forEach((item, i) => walk(item, `${path}[${i}]`));
    else if (typeof value === "object" && value !== undefined) {
      for (const [key, item] of Object.entries(value)) walk(item, path === "" ? key : `${path}.${key}`);
    }
  };
  walk(args, "");
  return found;
}
