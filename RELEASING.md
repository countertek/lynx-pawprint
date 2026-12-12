# Releasing

Releases are automated with [release-please](https://github.com/googleapis/release-please) and
published to npm with [trusted publishing](https://docs.npmjs.com/trusted-publishers), so no npm
token is stored in the repository.

## How a release happens

1. Every push to `main` runs `.github/workflows/release.yml`. release-please reads the
   Conventional Commits since the last release and opens or updates a release pull request that
   bumps `packages/lynx-pawprint/package.json`, `.release-please-manifest.json` and
   `packages/lynx-pawprint/CHANGELOG.md`.
2. Before 1.0, `feat` bumps the minor version, `fix` the patch, and a breaking change the minor.
3. Merging the release pull request tags `vX.Y.Z`, creates the GitHub release and runs the
   `publish` job, which tests, builds and runs `npm stage publish --provenance` using the job's OIDC
   token. Staging uploads the version without releasing it: a maintainer then approves it on
   npmjs.com (or with `npm stage approve <stage-id>`), which asks for their two-factor
   authentication, and only then does the version go live.

The release pull request is opened with the workflow's own token, and GitHub does not start
other workflows for pull requests opened that way, so CI does not run on it by itself. Its
change is only version and changelog text; close and reopen it to run CI if wanted.

## One-time setup: the 0.0.1 placeholder

npm only lets a trusted publisher be set on a package that already exists, so the first version
is published by hand. `packages/lynx-pawprint/package.json` already reads `0.0.1`, and the
release manifest starts there, so the first automated release follows from it.

From a clean checkout of `main`, signed in to npm with an account that will own the package:

```sh
pnpm install --frozen-lockfile
pnpm build
cd packages/lynx-pawprint
npm publish --dry-run            # check: lynx-pawprint@0.0.1, only dist, README, LICENSE, package.json
npm publish --access public
```

Then on npmjs.com, open the package's **Settings**, **Trusted publishing**, choose **GitHub
Actions** and enter:

| Field                | Value           |
| -------------------- | --------------- |
| Organization or user | `countertek`    |
| Repository           | `lynx-pawprint` |
| Workflow filename    | `release.yml`   |
| Environment          | leave empty     |

Leave **Allow npm publish** and **Allow npm dist-tag** unticked: npm marks direct publishing as
not recommended, and the workflow only needs the always-allowed `npm stage publish`.

If the publish job fails after release-please has tagged a version, fix the cause and run the
**Release** workflow by hand (Actions, Run workflow) on `main` to stage that version again.

Optionally, under **Publishing access**, require two-factor authentication and disallow tokens,
so only the workflow can publish.
