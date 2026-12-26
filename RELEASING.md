# Releasing

1. Change `version` in `package.json` and `src/version.ts` (a test keeps them equal), run `npm install --package-lock-only`, and add the version to `CHANGELOG.md`.
2. Merge to `main` with CI green.
3. Push the tag `X.Y.Z`. The Publish workflow tests again and publishes to npm with provenance.

## First version

npm sets up Trusted Publishing only on a package that already exists, so the owner publishes a placeholder once by hand:

1. In a clean clone: `npm ci --ignore-scripts && npm run build`, then `npm version 0.0.0-stage --no-git-tag-version`.
2. `npm login`, then `npm publish --ignore-scripts --access public --tag stage`. Discard the version change with `git checkout package.json package-lock.json`.
3. On npmjs.com, open the package's Settings and add the Trusted Publisher: GitHub Actions, this repository, workflow `publish.yml`, no environment, and allow `npm publish` (since September 2026 it is off by default). Or run `npx npm@^11.15.0 trust github @scrokroad/ai-sdk-provider --file publish.yml --repo pcaarvalho/scrokroad-ai-sdk-provider --allow-publish`. It expires if nothing is published within 2 days.
4. Push the tag `0.1.0`. No token is stored anywhere.

An `NPM_TOKEN` repository secret also works in place of steps 1 to 3. Delete it after the first version.
