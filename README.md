# lynx-pawprint

Product tours for [Lynx](https://lynxjs.org) (ReactLynx) apps, drawn with native Lynx views on
web, iOS, Android and desktop. See the package's [README](packages/lynx-pawprint/README.md) for
the API.

## Layout

- `packages/lynx-pawprint` – the published package, with the headless core at
  `lynx-pawprint/core`.
- `examples/basic` – a notes screen with a 3-step tour, built for Lynx and for web, with a
  Lynxtron host for macOS and Windows. See its
  [README](examples/basic/README.md).

## Development

Needs Node 24 and pnpm (the version in `package.json`'s `packageManager`).

```sh
pnpm install
pnpm verify   # static checks, tests, build, core import from plain Node
```

| Command                             | What it runs                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| `pnpm check:static`                 | lint, comment ratchet, format check, typecheck, fallow audit, doc refs, and guards  |
| `pnpm lint`                         | oxlint with type-aware, anti-slop, React, and repo rules                            |
| `pnpm format` / `pnpm format:check` | oxfmt                                                                               |
| `pnpm typecheck`                    | TypeScript, per package                                                             |
| `pnpm test`                         | Vitest unit, fast-check property, ReactLynx render, and guard tests                 |
| `pnpm build`                        | Rslib: unbundled ESM and `.d.ts` in `packages/lynx-pawprint/dist`, then the example |
| `pnpm e2e`                          | Playwright on the example's web build (run `pnpm build` first)                      |

lefthook runs the formatter and linter on staged files before each commit, and the typecheck,
doc-reference check, and guard tests before each push. CI runs every step above on Ubuntu for each
pull request. The Desktop workflow
walks the example's tour in its Lynxtron host on Windows and macOS runners; see the example's
[README](examples/basic/README.md#desktop). `pnpm e2e` needs
Playwright's Chromium once: `pnpm --filter lynx-pawprint-example-basic exec playwright install
chromium`.

Commits follow [Conventional Commits](https://www.conventionalcommits.org); releases are cut from
them. See [RELEASING.md](RELEASING.md).

## License

[Apache-2.0](LICENSE)
