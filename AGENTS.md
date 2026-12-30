# Agent Instructions

## Package Manager

- Use **pnpm**: `pnpm install` (version pinned in `package.json`).

## Commands

| Task                                                                  | Command                                |
| --------------------------------------------------------------------- | -------------------------------------- |
| Static gate (lint, comments, format, typecheck, fallow, docs, guards) | `pnpm check:static`                    |
| Full local verification (static + tests + build + plain-Node check)   | `pnpm verify`                          |
| Single test file                                                      | `pnpm vitest run path/to/file.test.ts` |
| Lower comment ratchet after removing comments                         | `pnpm comments:baseline`               |
| Web e2e (after `pnpm build`)                                          | `pnpm e2e`                             |

## External References

| Need                                     | File                               |
| ---------------------------------------- | ---------------------------------- |
| Repo overview and setup                  | `README.md`                        |
| Library API                              | `packages/lynx-pawprint/README.md` |
| Example app and desktop host             | `examples/basic/README.md`         |
| Conventional Commits and release process | `RELEASING.md`                     |

## Engineering Discipline

Trace the full call flow first (on bugs, grep every caller and fix the root cause once), then stop at the smallest flat, typed implementation:

- **Keep `packages/lynx-pawprint/src/core/` pure:** zero React, Lynx, or DOM imports (enforced by `.fallowrc.json` boundaries and `pnpm check:node`).
- **No new code comments:** `pawprint/no-comments` and `pnpm check:comments` ratchet existing counts down. Express intent in names, types, and tests; run `pnpm comments:baseline` after deleting existing comments.
- **Model state explicitly:** encode tour transitions and placement rules in discriminated unions and pure reducers.
- **Behavioral seam tests:** assert observable outcomes through public interfaces in Vitest (`fast-check` for properties). Avoid module mocking (`anti-slop/no-module-mocking`) and fixed real sleeps (`pawprint/no-real-sleep`); inject interfaces or use fake timers.
- **Attack the premise:** after two failed fixes sharing an assumption, test that assumption directly before attempting a third.
- **Prove it works:** verify against executed tests, `pnpm check:node`, or the built web/desktop example.

## Delivery Flow

1. **Code changes:** run `pnpm check:static`, the touched tests, and `pnpm build && pnpm check:node` (or `pnpm verify`) before pushing; leave `git status` clean on a non-`main` branch.
2. **Docs-only changes** (only `*.md` files changed): run `pnpm format:check && pnpm check:docs`.
3. **Commits:** follow Conventional Commits (`RELEASING.md`).

## Agent Complaints

After a task, if repo friction slowed work or needed a workaround, follow `.agents/skills/agent-complaint/SKILL.md` to file or comment on a `countertek/lynx-pawprint` issue. Never detour mid-task, never file security holes on GitHub, and strip secrets, PII, machine paths, and private repo or consumer names.
