# Releasing

1. Change `version` in `package.json` and `src/version.ts` (a test keeps them equal), run `npm install --package-lock-only`, and add the version to `CHANGELOG.md`.
2. Merge to `main` with CI green.
3. Push the tag `X.Y.Z`. The Publish workflow tests again and publishes to npm with provenance.

The first version needs an npm token in the `NPM_TOKEN` repository secret, because npm sets up Trusted Publishing on a package that already exists. After it, add this repository and `publish.yml` as the Trusted Publisher on npm and delete the secret.
