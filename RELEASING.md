# Releasing

1. Set `version` in `package.json` to the version to release, and merge that change to `main`.
2. Tag the merge commit on `main` with `v<version>` and push the tag:

   ```sh
   git tag v0.4.0
   git push origin v0.4.0
   ```

The tag starts `.github/workflows/publish.yml`. Its build job checks that the tag is `v` followed
by the `version` in `package.json` and that the tagged commit is on `main`, then installs with
`npm ci`, type-checks, runs the tests, packs the tarball and tests it installed in an empty
project. The publish job publishes that tarball to npm with a provenance statement. A version
with a hyphen, such as `0.5.0-rc.1`, goes to the `next` dist-tag; any other goes to `latest`.

To build and test without publishing, run the workflow by hand from the Actions tab with
`dry_run` checked (the default). Run on a branch, it skips the tag-name check; the commit must
still be on `main`.
