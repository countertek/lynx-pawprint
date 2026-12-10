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

## End-to-end tests

`e2e/notes-tour.spec.ts` drives the web build in Chromium at a phone-sized viewport. For each
step it checks that the spotlight's hole has the target's position and size, and it checks the
interactive step, the flip, the keys and a window resize.

```sh
pnpm --filter lynx-pawprint-example-basic exec playwright install chromium   # once
pnpm build
pnpm e2e
```
