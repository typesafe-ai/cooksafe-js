# @typesafe-ai/cooksafe

Helpers for the TypeSafe cookbooks at [docs.typesafe.ai](https://docs.typesafe.ai):

- a JSON file cache for the results of API calls, so a cookbook runs again from the saved results
  with no API key and no calls;
- links that open a state and its questions in the TypeSafe playground;
- display helpers that print markdown output.

```sh
npm install @typesafe-ai/cooksafe
```

It runs on Node 22.18 or newer and ships as an ES module with TypeScript declarations.

## The cache

`createJsonCache(path)` memoizes the JSON results of async functions in one file. Wrap a function
under a name, then call it with ONE object of named arguments:

```ts
import { fileURLToPath } from "node:url";
import { createJsonCache } from "@typesafe-ai/cooksafe";

const cache = createJsonCache(fileURLToPath(new URL("./my_cache.json", import.meta.url)));
const ask = cache("ask", async (args: { model: string; question: string }) => {
  /* the call, returning JSON data */
});
await ask({ model: "jev-latest", question: "Does the customer ask for a refund?" });
```

The first call runs the function and writes its result to the file. Later calls with the same name
and arguments return the stored result without calling the function, including in a later run
that loads the same file. Several functions can share one file. Each call returns a copy, so a
caller can change a result without changing the cache.

With `COOKSAFE_REPLAY=1`, a call whose result is not in the file throws instead of calling the
function, and nothing is written. Running a cookbook with it set shows that every result comes
from the cache.

The second argument takes `indent`: the number of spaces to indent the file by (`2` by default),
or `null` to write it on one line.

### Arguments and keys

The key is `cacheKey(name, args)`: the SHA-256 of the RFC 8785 canonical JSON of `{args, name}`.
`canonical(name, args)` returns that JSON text. Write argument keys in snake_case, as the
cookbooks' cache files do.

Arguments must be plain JSON data. A `Date`, a `Map`, a class instance, a function, a bigint,
`undefined`, `NaN`, an infinite number or an unpaired surrogate throws a `TypeError` that names
the parameter. So does an integer beyond 2^53 - 1, because JavaScript cannot hold it exactly; pass
such a value as a string.

`null` is a value and stays in the key. Leave an unset field out of the object; never set it to
`null` or `undefined`. A replay miss on arguments that hold `null` names their paths, which
`nullPaths(args)` also lists.

### Results

A result is stored as JSON and a live call returns what a replay would: a `Date` comes back as
its JSON string, a class instance as its fields. A result of `undefined`, a function, `NaN` or an
infinite number throws, and nothing is stored; inside an object, a field holding `undefined` or a
function is left out, as in JSON.

### The file

Entries loaded from the file are never rewritten: entries added in a run are put into the file's
own text before its closing brace, so every byte already in the file stays as it was. Loaded keys
keep their place, and the added keys follow in sorted order. In an entry this package writes, a
whole-number float (`1.0`) is written as `1`, and object keys that look like integers (`"10"`)
are written in ascending order.

## Playground links

`makePlaygroundLink({ state, questions })` returns a share link that opens the state and the
questions in the TypeSafe playground:

```ts
import { makePlaygroundLink } from "@typesafe-ai/cooksafe";

const link = makePlaygroundLink({
  state: { message: "Where is my order?" },
  questions: { refund: { type: "noul", instructions: "Does the customer ask for a refund?" } },
});
```

`state` is a string, an object or an array. `baseUrl` replaces the console host
(`https://console.typesafe.ai`), and `models` selects models in the playground.

## Display

`display(value)` prints a string as it is. `display(markdown(text))` prints markdown output:

```ts
import { display, markdown } from "@typesafe-ai/cooksafe";

display(markdown("**3 of 4** citations are supported by the source."));
```

With `COOKSAFE_RENDER=1` it prints the markdown between two marker lines, so a program that runs
the cookbook can find it and show it rendered.

## Environment variables

| Variable | Effect |
| --- | --- |
| `COOKSAFE_REPLAY=1` | A cache miss throws instead of calling the function, and nothing is written. |
| `COOKSAFE_RENDER=1` | `display(markdown(text))` prints the text between marker lines. |
| `COOKSAFE_READ_KEYS_FILE` | A file path. Every cache lookup appends a line to it: the cache file's absolute path, a tab, and the key. |

## Development

```sh
npm ci              # install
npm test            # run the tests
npm run typecheck   # type-check the source and the tests
npm run pack:check  # build, pack into release/ and test the tarball installed in an empty project
```
