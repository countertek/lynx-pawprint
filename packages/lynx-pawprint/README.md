# lynx-pawprint

Product tours for [Lynx](https://lynxjs.org) (ReactLynx) apps. The tour logic is headless and
kept apart from rendering, and the overlay is drawn with ordinary Lynx views, so it runs where
there is no DOM: web, iOS, Android and the desktop renderer.

> Early work: proven on web, iOS, Android, macOS and Windows with the example app.

## Install

```sh
pnpm add lynx-pawprint
```

`@lynx-js/react` and `@lynx-js/types` are peer dependencies. The package ships JSX, which the
app's ReactLynx plugin compiles, so nothing else needs setting up.

## Usage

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

A step's `title` and `body` are text or any ReactLynx node. A step without a `target` shows as
a centred dialog. `interactive: true` leaves the highlighted element tappable.

### useTour()

Returns `start(tourId, index?)`, `startIfUnseen(tourId)`, `next()`, `prev()`, `skip()`,
`dismiss()`, `remeasure()`, `handleBack()`, and the current `tourId`, `state`, `step` and
`progressText` ("2 of 3").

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

### Overlay and theming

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

### Accessibility

The overlay takes `accessibility-exclusive-focus`, so a screen reader stays inside the tour.
Each step moves accessibility focus to the tooltip and announces its title and progress where
the host supports `lynx.accessibilityAnnounce`. Buttons carry labels from `labels`. On web the
tooltip is a `role="dialog"` with `aria-modal` and `aria-labelledby`.

## Core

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

| Event                        | Effect                                                                                                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `START` (`index?`)           | Starts at `index` (default 0); status `started`.                                                                                                                                            |
| `STEP.NEXT`                  | Next step; from the last step the tour ends `completed`.                                                                                                                                    |
| `STEP.PREV`                  | Previous step; nothing on the first step.                                                                                                                                                   |
| `STEP.SET` (`index`)         | Jumps to a step.                                                                                                                                                                            |
| `SKIP`                       | Ends `skipped`.                                                                                                                                                                             |
| `DISMISS`                    | Ends `dismissed`, or `completed` on the last step.                                                                                                                                          |
| `STEPS.SET` (`steps`)        | Replaces the steps; a running tour re-resolves its step, and ends `dismissed` if none are left.                                                                                             |
| `TARGET.RESOLVED` (`index`)  | Shows the step. A step with no `target` shows as a centred dialog (`centered: true`).                                                                                                       |
| `TARGET.NOT_FOUND` (`index`) | Follows `onTargetMissing`: `skip` moves on in the direction of travel (past the last step the tour ends `completed`), `center` shows the step as a centred dialog, `stop` ends `not-found`. |

`settleBeforeShow(step)` waits for a step's async `beforeShow` for at most 3 seconds and
reports `none`, `ready`, `timeout` or `failed`; it never rejects.

### Placement

`place(targetRect, tooltipSize, viewport, { side, align, gap, margin, arrowPadding })` returns the
tooltip's `x`, `y`, the `side` it went to and the `arrow` offset along the edge facing the
target. It tries the preferred side, then the opposite side, then the remaining sides by most
room; a side fits when the tooltip, `gap` away from the target, lies wholly inside the viewport
`margin` (default 8). It shifts the tooltip along that side to stay inside the margin, and
centres it (`side: "center"`, `arrow: null`) when no side fits. The arrow offset stays at least `arrowPadding` from the tooltip's corners. `parsePlacement("bottom-end")` splits a
step's `placement` into `side` and `align`.

## License

Apache-2.0
