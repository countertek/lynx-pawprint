# anti-slop provenance

- **Source:** https://github.com/dmmulroy/anti-slop
- **Source commit:** `c44ef22ca116d0ba62a3ff663a0bd13a3f3fa40b` (verified identical to skill assets at install)
- **Install path:** `npx skills add dmmulroy/anti-slop --skill install-anti-slop`, then `node .agents/skills/install-anti-slop/scripts/install.mjs`
- **Installed plugin:** `tools/oxlint/anti-slop/` (generic + `effect/`)
- **Oxlint peer:** `@oxlint/plugins`, pinned to the installed `oxlint` version in root `package.json`
- **Deviations:** none — Effect rule group enabled because `apps/api` depends on `effect`
