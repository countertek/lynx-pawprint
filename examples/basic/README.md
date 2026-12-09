# Notes example

A notes screen with a 3-step `lynx-pawprint` tour:

1. `#new-note`, the **+ New** button at the top right; the tooltip sits below it.
2. `#note-2`, the second note inside the scroll view; the step is interactive, so the note
   takes taps while it is highlighted.
3. `#tab-settings`, the bottom tab; its step asks for the bottom side, has no room there, and
   flips above.

The tour starts on first open through `startIfUnseen`; the **?** button replays it.

## Run it

From the repository root:

```sh
pnpm install
pnpm build          # the package, then this example's Lynx and web bundles
pnpm --filter lynx-pawprint-example-basic exec rsbuild preview -c web/rsbuild.config.ts
```

Then open the address it prints. `web/` holds the host page, which loads `main.web.bundle`
into a `<lynx-view>`.

For iOS and Android, `pnpm --filter lynx-pawprint-example-basic dev` serves
`main.lynx.bundle` for Lynx Explorer.

## End-to-end tests

`e2e/notes-tour.spec.ts` drives the web build in Chromium at a phone-sized viewport. For each
step it checks that the spotlight's hole has the target's position and size, and it checks the
interactive step, the flip, the keys and a window resize.

```sh
pnpm --filter lynx-pawprint-example-basic exec playwright install chromium   # once
pnpm build
pnpm e2e
```
