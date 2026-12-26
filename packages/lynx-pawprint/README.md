<div align="center" markdown>

# 🐾 lynx-pawprint

**Product tours for Lynx apps.** A headless tour reducer, a `TourProvider` and a spotlight overlay drawn with ordinary Lynx views, so the same tour runs on web, iOS, Android, macOS and Windows.

**[Example](https://github.com/countertek/lynx-pawprint/tree/main/examples/basic)** · **[Core](#-core)** · **[Releasing](https://github.com/countertek/lynx-pawprint/blob/main/RELEASING.md)**

[![npm](https://img.shields.io/npm/v/lynx-pawprint?logo=npm)](https://www.npmjs.com/package/lynx-pawprint)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://github.com/countertek/lynx-pawprint/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Lynx](https://img.shields.io/badge/Lynx-ReactLynx-black)](https://lynxjs.org)

[Changelog](https://github.com/countertek/lynx-pawprint/blob/main/packages/lynx-pawprint/CHANGELOG.md) · [Report Bug](https://github.com/countertek/lynx-pawprint/issues) · [Request Feature](https://github.com/countertek/lynx-pawprint/issues)

<img src="https://raw.githubusercontent.com/countertek/lynx-pawprint/main/docs/assets/tour-step-1.png" alt="Step 1 of 3: the + New button is ringed and a tooltip titled Write a note sits below it" width="240"> <img src="https://raw.githubusercontent.com/countertek/lynx-pawprint/main/docs/assets/tour-step-2.png" alt="Step 2 of 3: the Trip to Kyoto note is ringed with the tooltip below it" width="240"> <img src="https://raw.githubusercontent.com/countertek/lynx-pawprint/main/docs/assets/tour-step-3.png" alt="Step 3 of 3: the Settings tab is ringed and the tooltip flipped above it" width="240">

<sub>The notes example's 3-step tour, drawn by Lynx's desktop renderer on macOS.</sub>

</div>

## 🎯 When to use this

You are building a **ReactLynx** app and want a first-run walkthrough: dim the screen, ring one element at a time and explain it in a tooltip. Lynx has no DOM, so DOM-based tour libraries do not apply; this one measures targets with Lynx's selector query and draws everything with Lynx views.

| Need                           | What you get                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| **One tour on every platform** | The same overlay on web, iOS, Android, macOS and Windows, proven with the example app                        |
| **Headless logic**             | `lynx-pawprint/core`: a pure reducer and a placement function with no dependencies, importable in plain Node |
| **Seen-once tours**            | `startIfUnseen` with your own `storage`, keyed by `tourId@version`                                           |
| **Your own look**              | CSS variables and a class name per overlay part; `renderTooltip` for custom content                          |
| **Accessible by default**      | Exclusive accessibility focus, announced steps, labelled buttons                                             |

## 📱 Platforms

| Platform    | Status | How it is checked                                                    |
| ----------- | ------ | -------------------------------------------------------------------- |
| **Web**     | Proven | Playwright walks the example's tour                                  |
| **iOS**     | Proven | Example in Lynx Explorer on a simulator                              |
| **Android** | Proven | Example in Lynx Explorer on an emulator                              |
| **macOS**   | Proven | Lynxtron host; a check compares each spotlight with its target's box |
| **Windows** | Proven | The same check on a GitHub Actions runner                            |

## 📦 Install

```sh
pnpm add lynx-pawprint
```

`@lynx-js/react` and `@lynx-js/types` are peer dependencies. The package ships JSX, which the
app's ReactLynx plugin compiles, so nothing else needs setting up.

## 🚀 Usage

Give each target an `id`, wrap the screen in `TourProvider`, and start the tour from `useTour()`.

```tsx
import { useEffect } from "@lynx-js/react";
import { TourProvider, useTour } from "lynx-pawprint";
import type { TourDefinition } from "lynx-pawprint";

const NOTES_TOUR: TourDefinition = {
  id: "notes-intro",
  version: 1,
  steps: [
    { id: "new-note", target: "#new-note", title: "Write a note", placement: "bottom-end" },
    { id: "note-2", target: "#note-2", title: "Open a note", interactive: true },
    { id: "settings", target: "#tab-settings", title: "Settings live here" },
  ],
};

function Notes() {
  const tour = useTour();

  useEffect(() => {
    void tour.startIfUnseen("notes-intro");
  }, []);

  return <view>{/* ...the screen, with #new-note, #note-2 and #tab-settings... */}</view>;
}

export function App() {
  return (
    <TourProvider tours={[NOTES_TOUR]}>
      <Notes />
    </TourProvider>
  );
}
```

[`examples/basic`](https://github.com/countertek/lynx-pawprint/tree/main/examples/basic) is
this notes screen, runnable on web.

### TourProvider

| Prop             | Default        | What it does                                                                              |
| ---------------- | -------------- | ----------------------------------------------------------------------------------------- |
| `tours`          | required       | The tours, each `{ id, version?, steps, onTargetMissing? }`.                              |
| `storage`        | memory         | `{ get(key), set(key, value) }` holding "tour seen" records under `tourId@version`.       |
| `keyboard`       | `true`         | Esc dismisses, ArrowRight and Enter go next, ArrowLeft goes back. `false` turns them off. |
| `zIndex`         | `1000`         | z-index of the overlay.                                                                   |
| `labels`         | English        | `next`, `back`, `done`, `skip`, `close` and `progress(current, total)`.                   |
| `renderTooltip`  | built-in       | A render function, without hooks, for the tooltip content; the overlay places it.         |
| `measurer`       | selector query | Finds and measures targets; swap it in tests.                                             |
| `onStepChange`   |                | `(step, index, tourId)` when a step shows.                                                |
| `onStatusChange` |                | `(status, tourId)`: `started`, `completed`, `skipped`, `dismissed` or `not-found`.        |
| `reducedMotion`  | globalProps    | `true` turns the overlay's fades and glides into cuts; see [Motion](#motion).             |

A step's `title` and `body` are text or any ReactLynx node. A step without a `target` shows as
a centred dialog. `interactive: true` leaves the highlighted element tappable.

### useTour()

Returns `start(tourId, index?)`, `startIfUnseen(tourId)`, `next()`, `prev()`, `skip()`,
`dismiss()`, `remeasure()`, `handleBack()`, and the current `tourId`, `state`, `step` and
`progressText` ("2 of 3", counting only the steps the tour can show when `onTargetMissing` is
`"skip"`).

- `start` returns whether the tour started. An unknown id, a tour with no steps or an index
  past its end returns `false` and leaves a running tour as it is.
- `startIfUnseen` starts the tour only when storage has no record for `tourId@version`. A tour
  that ends completed, skipped or dismissed is recorded; bump `version` to show it again.
- `handleBack()` is for the Android back button or gesture: it dismisses a showing tour and
  returns `true`, or returns `false` so the app handles the back press itself.
- `remeasure()` measures the current target again, for a layout change the tour cannot see.

### Measuring

The default measurer runs `lynx.createSelectorQuery()` on the background thread: it scrolls
the target into view and reads its `boundingClientRect` when a step is entered, and reads it
again on `onWindowResize`, when the overlay's own size changes, and on `remeasure()`.

### 🎨 Overlay and theming

The overlay is a fixed layer drawn with ordinary views: a frame whose borders dim everything
around the target, a spotlight over the target whose clipped box shadow draws the ring and dims
its rounded corners, four clear views that catch taps outside it, a fifth over the target unless
the step is interactive, and the tooltip with a rotated-square arrow. The tooltip goes on the
step's `placement` side, flips to the opposite side, then to the side with most room, and is
centred when nothing fits.

Each part has a class name to style: `pawprint-root`, `pawprint-backdrop`, `pawprint-frame`,
`pawprint-spotlight`, `pawprint-spotlight-shape`, `pawprint-blocker`, `pawprint-tooltip`,
`pawprint-arrow`, `pawprint-title`, `pawprint-body`, `pawprint-progress` and `pawprint-button`.
Colours and sizes come from CSS variables, set on `.pawprint-root` or an ancestor:

| Variable                  | Default                    |
| ------------------------- | -------------------------- |
| `--pawprint-dim`          | `rgba(15, 18, 25, 0.62)`   |
| `--pawprint-ring`         | `rgba(255, 255, 255, 0.9)` |
| `--pawprint-spot-padding` | `6px`                      |
| `--pawprint-spot-radius`  | `10px`                     |
| `--pawprint-tooltip-bg`   | `#ffffff`                  |
| `--pawprint-tooltip-fg`   | `#1d2330`                  |
| `--pawprint-accent`       | `#3d5afe`                  |

### Motion

The overlay fades in when a tour starts and out when it ends. Between steps the dim stays up:
the hole and the tooltip glide from the last target to the next while it is measured, so the
screen never flashes. The tooltip keeps the shown step's title, body and progress until the next
target is found, so a step skipped for a missing target never shows, and a tour whose last step
is missing fades out from the step it was on. The glides take 240 ms and the fades 160 to 200 ms.

Under reduced motion every change is a cut. Lynx has no reduced-motion query of its own, and
Lynx for web drops CSS `@media`, so the host says so: pass `reducedMotion`, or leave it unset
and set `prefersReducedMotion` in the Lynx view's globalProps. On web, read it from
`matchMedia("(prefers-reduced-motion: reduce)")`, as the example's
[host page](https://github.com/countertek/lynx-pawprint/tree/main/examples/basic/web/main.ts)
does; on iOS, from `UIAccessibility.isReduceMotionEnabled`; on Android, from the animator
duration scale being 0.

Lynx's transitions on iOS and Android cover `left`, `top`, `width`, `height` and `opacity` but
not border widths, so there the dim frame may move to the next hole at once while the ring
glides.

### ♿ Accessibility

The overlay takes `accessibility-exclusive-focus`, so a screen reader stays inside the tour.
Each step moves accessibility focus to the tooltip and announces its title and progress where
the host supports `lynx.accessibilityAnnounce`. Buttons carry labels from `labels`. On web the
tooltip is a `role="dialog"` with `aria-modal` and `aria-labelledby`.

## 🧩 Core

`lynx-pawprint/core` is the headless part, with no dependencies and no JSX: the reducer and
the placement function that `TourProvider` and the overlay are built on. Its files are plain
`.js`, so it also imports in plain Node and test runners; the rest of the package ships as
`.jsx` for a ReactLynx app's bundler.

```ts
import { initialTourState, place, tourReducer } from "lynx-pawprint/core";

const steps = [
  { id: "new-note", target: "#new-note", title: "Write a note", placement: "bottom-end" },
  { id: "note-2", target: "#note-2", title: "Open a note", interactive: true },
  { id: "settings", target: "#tab-settings", title: "Settings live here", placement: "top" },
] as const;

let state = initialTourState(steps, "skip");
state = tourReducer(state, { type: "START" }); // resolving step 0
// ...find and measure #new-note, then:
state = tourReducer(state, { type: "TARGET.RESOLVED", index: 0 }); // active
state = tourReducer(state, { type: "STEP.NEXT" });
```

### The reducer

`tourReducer(state, event)` is the whole step logic as a pure function. Its states are
`inactive`, `resolving` and `active`. A tour enters `resolving` on each step; the caller finds
and measures the step's target and answers with `TARGET.RESOLVED` or `TARGET.NOT_FOUND` for that
step's index. Answers for a step the tour already left are ignored.

| Event                                    | Effect                                                                                                                                                                                                                                |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `START` (`index?`)                       | Starts at `index` (default 0); status `started`.                                                                                                                                                                                      |
| `STEP.NEXT`                              | Next step; from the last step the tour ends `completed`.                                                                                                                                                                              |
| `STEP.PREV`                              | Previous step; nothing on the first step.                                                                                                                                                                                             |
| `STEP.SET` (`index`)                     | Jumps to a step.                                                                                                                                                                                                                      |
| `SKIP`                                   | Ends `skipped`.                                                                                                                                                                                                                       |
| `DISMISS`                                | Ends `dismissed`, or `completed` on the last step.                                                                                                                                                                                    |
| `STEPS.SET` (`steps`)                    | Replaces the steps; a running tour re-resolves its step, and ends `dismissed` if none are left.                                                                                                                                       |
| `TARGET.RESOLVED` (`index`)              | Shows the step. A step with no `target` shows as a centred dialog (`centered: true`).                                                                                                                                                 |
| `TARGET.NOT_FOUND` (`index`)             | Follows `onTargetMissing`: `skip` records the step as skipped and moves on in the direction of travel (past the last reachable step the tour ends `completed`), `center` shows the step as a centred dialog, `stop` ends `not-found`. |
| `TARGETS.PROBED` (`missing`, `present?`) | Updates which steps are skipped under `onTargetMissing: "skip"` without moving the active step, so progress (`tourProgress`, `isFirstStep`, `isLastStep`) reflects only the steps the tour can show.                                  |

`tourProgress(state)` returns `{ index, current, total }` over the steps the tour can show,
excluding skipped steps. `settleBeforeShow(step)` waits for a step's async `beforeShow` for at most
3 seconds and reports `none`, `ready`, `timeout` or `failed`; it never rejects.

### Placement

`place(targetRect, tooltipSize, viewport, { side, align, gap, margin, arrowPadding })` returns the
tooltip's `x`, `y`, the `side` it went to and the `arrow` offset along the edge facing the
target. It tries the preferred side, then the opposite side, then the remaining sides by most
room; a side fits when the tooltip, `gap` away from the target, lies wholly inside the viewport
`margin` (default 8). It shifts the tooltip along that side to stay inside the margin, and
centres it (`side: "center"`, `arrow: null`) when no side fits. The arrow offset stays at least `arrowPadding` from the tooltip's corners. `parsePlacement("bottom-end")` splits a
step's `placement` into `side` and `align`.

## 🔗 Links

- [Example app](https://github.com/countertek/lynx-pawprint/tree/main/examples/basic)
- [Releasing](https://github.com/countertek/lynx-pawprint/blob/main/RELEASING.md)
- [License (Apache-2.0)](https://github.com/countertek/lynx-pawprint/blob/main/LICENSE)
- [Issues](https://github.com/countertek/lynx-pawprint/issues)

---

#### 📝 License

Copyright © 2026 [countertek](https://github.com/countertek). <br />
This project is [Apache-2.0](https://github.com/countertek/lynx-pawprint/blob/main/LICENSE) licensed.
