# lynx-pawprint

Product tours for [Lynx](https://lynxjs.org) (ReactLynx) apps, drawn with native Lynx views on
web, iOS, Android and desktop. See the package's [README](packages/lynx-pawprint/README.md) for
the API.

## Layout

- `packages/lynx-pawprint` – the published package, with the headless core at
  `lynx-pawprint/core`.

## Development

Needs Node 24 and pnpm (the version in `package.json`'s `packageManager`).

```sh
pnpm install
pnpm verify   # lint, format check, typecheck, tests, build
```

| Command                             | What it runs                                                      |
| ----------------------------------- | ----------------------------------------------------------------- |
| `pnpm lint`                         | oxlint with type-aware rules                                      |
| `pnpm format` / `pnpm format:check` | oxfmt                                                             |
| `pnpm typecheck`                    | TypeScript, per package                                           |
| `pnpm test`                         | Vitest unit and fast-check property tests                         |
| `pnpm build`                        | Rslib: unbundled ESM and `.d.ts` in `packages/lynx-pawprint/dist` |

lefthook runs the formatter and linter on staged files before each commit, and the typecheck
before each push. CI runs every step above on Ubuntu for each pull request.

Commits follow [Conventional Commits](https://www.conventionalcommits.org); releases are cut from
them. See [RELEASING.md](RELEASING.md).

## License

[Apache-2.0](LICENSE)
