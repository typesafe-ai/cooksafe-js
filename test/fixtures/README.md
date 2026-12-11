# Test fixtures

`cache_keys.json` pins the canonical JSON text and the cache key expected for each set of arguments, and `playground_links.json` pins the exact share link expected for each state, set of questions and models. `json_text.json` pins the JSON text a cache file is written in, indented and on one line, for values from nested containers to escaped strings and edge-case numbers. `citation_check_cache.json` is a real cache file published with a TypeSafe cookbook; the cache tests append to a copy of it and check that every original byte stays as it was.
