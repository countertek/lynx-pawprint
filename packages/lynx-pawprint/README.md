# lynx-pawprint

Product tours for [Lynx](https://lynxjs.org) (ReactLynx) apps. The tour logic is headless and
kept apart from rendering, and the overlay is drawn with ordinary Lynx views, so it runs where
there is no DOM: web, iOS, Android and the desktop renderer.

> Early work. This release holds the headless core only; the ReactLynx provider, hook and
> overlay come next.

## Install

```sh
pnpm add lynx-pawprint
```

## Core

`lynx-pawprint/core` is plain TypeScript with no dependencies.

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
