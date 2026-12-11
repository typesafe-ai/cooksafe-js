// The JSON text a cache file and a playground link are written in: `, ` and `: ` separators
// (or an indent), non-ASCII characters escaped unless asked otherwise, and a number with a
// fraction or an exponent written in its shortest form. JavaScript has one number type, so a
// whole-number float such as 1.0 is written as `1`.

export interface JsonTextOptions {
  indent?: number | null;
  ensureAscii?: boolean;
}

const ESCAPES: Record<string, string> = {
  '"': '\\"',
  "\\": "\\\\",
  "\n": "\\n",
  "\r": "\\r",
  "\t": "\\t",
  "\b": "\\b",
  "\f": "\\f",
};

function hex4(code: number): string {
  return "\\u" + code.toString(16).padStart(4, "0");
}

function quote(text: string, ensureAscii: boolean): string {
  const pattern = ensureAscii ? /[\\"]|[^ -~]/gu : /[\\"\x00-\x1f]/g;
  const body = text.replace(pattern, (ch) => {
    const known = ESCAPES[ch];
    if (known !== undefined) return known;
    const code = ch.codePointAt(0)!;
    if (code > 0xffff) {
      const offset = code - 0x10000;
      return hex4(0xd800 + (offset >> 10)) + hex4(0xdc00 + (offset & 0x3ff));
    }
    return hex4(code);
  });
  return `"${body}"`;
}

/** A number: whole numbers in digits, others in the shortest text that reads back the same. */
function number(value: number): string {
  if (!Number.isFinite(value)) throw new TypeError(`${value} is not a JSON number`);
  if (Object.is(value, -0)) return "-0.0";
  if (Number.isInteger(value) && Math.abs(value) < 1e16) return String(value);
  const [mantissa, exp] = value.toExponential().split("e") as [string, string];
  const sign = mantissa.startsWith("-") ? "-" : "";
  const digits = mantissa.replace("-", "").replace(".", "");
  const e = Number(exp);
  if (e < -4 || e >= 16) {
    const head = digits.length > 1 ? `${digits[0]}.${digits.slice(1)}` : digits;
    return `${sign}${head}e${e < 0 ? "-" : "+"}${String(Math.abs(e)).padStart(2, "0")}`;
  }
  if (e < 0) return `${sign}0.${"0".repeat(-e - 1)}${digits}`;
  if (digits.length <= e + 1) return `${sign}${digits}${"0".repeat(e + 1 - digits.length)}.0`;
  return `${sign}${digits.slice(0, e + 1)}.${digits.slice(e + 1)}`;
}

export function jsonText(value: unknown, options: JsonTextOptions = {}): string {
  const indent = options.indent ?? null;
  const ensureAscii = options.ensureAscii ?? true;
  const itemSep = indent === null ? ", " : ",";

  const write = (v: unknown, level: number): string => {
    if (v === null) return "null";
    if (v === true) return "true";
    if (v === false) return "false";
    if (typeof v === "string") return quote(v, ensureAscii);
    if (typeof v === "number") return number(v);
    const wrap = (open: string, close: string, parts: string[]): string => {
      if (parts.length === 0) return open + close;
      if (indent === null) return open + parts.join(itemSep) + close;
      const inner = "\n" + " ".repeat(indent * (level + 1));
      const outer = "\n" + " ".repeat(indent * level);
      return open + inner + parts.join(itemSep + inner) + outer + close;
    };
    if (Array.isArray(v)) return wrap("[", "]", v.map((item) => write(item, level + 1)));
    if (typeof v === "object" && v !== undefined) {
      const parts = Object.entries(v).map(([k, item]) => `${quote(k, ensureAscii)}: ${write(item, level + 1)}`);
      return wrap("{", "}", parts);
    }
    throw new TypeError(`${typeof v} is not JSON serialisable`);
  };
  return write(value, 0);
}
