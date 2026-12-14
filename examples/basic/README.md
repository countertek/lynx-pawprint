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
into a `<lynx-view>` and passes the browser's reduced-motion setting to the tour as
`prefersReducedMotion` in globalProps.

### iOS and Android

The example runs in [Lynx Explorer](https://github.com/lynx-family/lynx/releases) (the
`LynxExplorer-arm64.app.tar.gz` and `LynxExplorer-noasan-release.apk` assets), on a simulator or
a device. Build the package once, then serve the Lynx bundle:

```sh
pnpm --filter lynx-pawprint build
pnpm --filter lynx-pawprint-example-basic dev    # prints the main.lynx.bundle address
```

Paste the printed address into Lynx Explorer, or open it from the command line:

```sh
# iOS simulator: launch Explorer straight into the bundle
SIMCTL_CHILD_lynx_initial_url=http://localhost:3000/main.lynx.bundle \
  xcrun simctl launch booted com.lynx.LynxExplorer

# Android emulator: forward the port, then open the bundle by link
adb reverse tcp:3000 tcp:3000
adb shell am start -a android.intent.action.VIEW \
  -d "'lynx://open?url=http%3A%2F%2Flocalhost%3A3000%2Fmain.lynx.bundle'"
```

Each step's dim and ring should sit on its target, as on web. The example keeps "tour seen" in
memory, so the tour starts again each time the bundle opens.

### macOS and Windows

On desktop the example opens in a small [Lynxtron](https://lynxjs.org/next/lynxtron/) host,
`desktop/main.cjs`, which loads the same `main.lynx.bundle` in a phone-sized window. Lynx's
Clay renderer draws it. After `pnpm build`:

```sh
pnpm --filter lynx-pawprint-example-basic desktop
```

The first run unpacks the Lynxtron runtime that `pnpm install` fetched for your platform
(macOS on Apple silicon or Intel, Windows on x64).

## End-to-end tests

`e2e/notes-tour.spec.ts` drives the web build in Chromium at a phone-sized viewport. For each
step it checks that the spotlight's hole has the target's position and size, and it checks the
interactive step, the flip, the keys and a window resize. It records a step change frame by
frame: the dim and the tooltip stay up on every frame and the hole glides, or, under reduced
motion, moves in one cut.

```sh
pnpm --filter lynx-pawprint-example-basic exec playwright install chromium   # once
pnpm build
pnpm e2e
```

### Desktop

`desktop/check-tour.mjs` walks the same tour in the desktop host. It starts the host with
Lynxtron's DevTool runtime and reads the page through [agent-lynx](https://www.npmjs.com/package/agent-lynx).
For each step it checks that the spotlight's hole has the target's position and size, and it
checks the interactive step, the flip and Done. It saves a screenshot of each step and the
host's log in `desktop-results/`, or in the folder you pass it.

```sh
pnpm build
pnpm --filter lynx-pawprint-example-basic desktop:check
```

On a fresh install the runtime turns DevTool on at the first connection and lists the page only
in new windows, so the check restarts the host once when no page shows. The Desktop workflow
runs it on Windows and macOS runners for each pull request and keeps the screenshots.
