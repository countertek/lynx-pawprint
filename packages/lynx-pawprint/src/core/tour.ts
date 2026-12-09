import type { Placement } from "./place";

export type TourValue = "inactive" | "resolving" | "active";

export type TourStatus = "started" | "completed" | "skipped" | "dismissed" | "not-found";

export type OnTargetMissing = "skip" | "center" | "stop";

export interface TourStep<Content = unknown> {
  readonly id: string;
  /** Selector of the element to highlight, `#id` by convention. A step without one is a centred dialog. */
  readonly target?: string;
  readonly title?: Content;
  readonly body?: Content;
  readonly placement?: Placement;
  /** Leaves the spotlight hole open so the highlighted element takes taps. */
  readonly interactive?: boolean;
  /** Runs before the target is measured; a step waits at most {@link BEFORE_SHOW_TIMEOUT_MS} for it. */
  readonly beforeShow?: () => Promise<void>;
  readonly meta?: Readonly<Record<string, unknown>>;
}

export interface TourState<Content = unknown> {
  readonly value: TourValue;
  readonly steps: readonly TourStep<Content>[];
  readonly index: number;
  readonly status: TourStatus | null;
  /** The way the tour last moved, so a skipped missing target keeps going the same way. */
  readonly direction: 1 | -1;
  /** True while the active step shows as a centred dialog: it has no target, or its target is missing under `center`. */
  readonly centered: boolean;
  readonly onTargetMissing: OnTargetMissing;
}

export type TourEvent<Content = unknown> =
  | { readonly type: "START"; readonly index?: number }
  | { readonly type: "STEP.NEXT" }
  | { readonly type: "STEP.PREV" }
  | { readonly type: "STEP.SET"; readonly index: number }
  | { readonly type: "SKIP" }
  | { readonly type: "DISMISS" }
  | { readonly type: "STEPS.SET"; readonly steps: readonly TourStep<Content>[] }
  | { readonly type: "TARGET.RESOLVED"; readonly index: number }
  | { readonly type: "TARGET.NOT_FOUND"; readonly index: number };

export const BEFORE_SHOW_TIMEOUT_MS = 3000;

export function initialTourState<Content>(
  steps: readonly TourStep<Content>[],
  onTargetMissing: OnTargetMissing = "skip",
): TourState<Content> {
  return {
    value: "inactive",
    steps,
    index: 0,
    status: null,
    direction: 1,
    centered: false,
    onTargetMissing,
  };
}

export function isFirstStep(state: TourState): boolean {
  return state.index === 0;
}

export function isLastStep(state: TourState): boolean {
  return state.index === state.steps.length - 1;
}

function isRunning(state: TourState): boolean {
  return state.value !== "inactive";
}

function hasStep(state: TourState, index: number): boolean {
  return Number.isInteger(index) && index >= 0 && index < state.steps.length;
}

function resolve<Content>(
  state: TourState<Content>,
  index: number,
  direction: 1 | -1,
): TourState<Content> {
  return { ...state, value: "resolving", index, direction, centered: false };
}

function end<Content>(state: TourState<Content>, status: TourStatus): TourState<Content> {
  return { ...state, value: "inactive", status, centered: false };
}

function skipMissing<Content>(state: TourState<Content>): TourState<Content> {
  const next = state.index + state.direction;

  if (hasStep(state, next)) return resolve(state, next, state.direction);

  if (state.direction === -1 && hasStep(state, state.index + 1))
    return resolve(state, state.index + 1, 1);

  return end(state, "completed");
}

/**
 * The tour's whole step logic, as a pure function. Event names and the step model follow
 * Zag.js Tour; finding and measuring targets is left to the caller, which answers each
 * `resolving` state with TARGET.RESOLVED or TARGET.NOT_FOUND for that index.
 */
export function tourReducer<Content>(
  state: TourState<Content>,
  event: TourEvent<Content>,
): TourState<Content> {
  switch (event.type) {
    case "START": {
      const index = event.index ?? 0;

      if (!hasStep(state, index)) return state;

      return { ...resolve(state, index, 1), status: "started" };
    }
    case "STEP.NEXT": {
      if (!isRunning(state)) return state;

      if (isLastStep(state)) return end(state, "completed");

      return resolve(state, state.index + 1, 1);
    }
    case "STEP.PREV": {
      if (!isRunning(state) || isFirstStep(state)) return state;

      return resolve(state, state.index - 1, -1);
    }
    case "STEP.SET": {
      if (!isRunning(state) || !hasStep(state, event.index)) return state;

      return resolve(state, event.index, event.index < state.index ? -1 : 1);
    }
    case "SKIP": {
      if (!isRunning(state)) return state;

      return end(state, "skipped");
    }
    case "DISMISS": {
      if (!isRunning(state)) return state;

      return end(state, isLastStep(state) ? "completed" : "dismissed");
    }
    case "STEPS.SET": {
      const next = { ...state, steps: event.steps };

      if (!isRunning(state)) return next;

      if (event.steps.length === 0) return end(next, "dismissed");

      return resolve(next, Math.min(state.index, event.steps.length - 1), state.direction);
    }
    case "TARGET.RESOLVED": {
      if (state.value !== "resolving" || event.index !== state.index) return state;

      return {
        ...state,
        value: "active",
        centered: state.steps[state.index]?.target === undefined,
      };
    }
    case "TARGET.NOT_FOUND": {
      if (state.value !== "resolving" || event.index !== state.index) return state;

      switch (state.onTargetMissing) {
        case "center":
          return { ...state, value: "active", centered: true };
        case "stop":
          return end(state, "not-found");
        case "skip":
          return skipMissing(state);
      }
    }
  }
}

export type BeforeShowOutcome = "none" | "ready" | "timeout" | "failed";

/**
 * Waits for a step's `beforeShow`, giving up after `timeoutMs`. It never rejects: the tour
 * goes on to measure the target whatever the outcome, and the outcome says why.
 */
export function settleBeforeShow(
  step: TourStep,
  timeoutMs: number = BEFORE_SHOW_TIMEOUT_MS,
): Promise<BeforeShowOutcome> {
  const { beforeShow } = step;

  if (beforeShow === undefined) return Promise.resolve("none");

  return new Promise((done) => {
    const timer = setTimeout(() => done("timeout"), timeoutMs);
    const settle = (outcome: BeforeShowOutcome): void => {
      clearTimeout(timer);
      done(outcome);
    };

    try {
      beforeShow().then(
        () => settle("ready"),
        () => settle("failed"),
      );
    } catch {
      settle("failed");
    }
  });
}
