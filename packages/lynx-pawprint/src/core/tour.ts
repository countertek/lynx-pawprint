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
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- public extension bag on TourStep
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
  /** Indices of steps known to be skipped under `onTargetMissing: "skip"`, sorted ascending. */
  readonly skipped: readonly number[];
}

export interface TourProgress {
  /** 0-based position of the current step among the steps the tour can show. */
  readonly index: number;
  /** 1-based step number for display (`index + 1`), or 0 when no step can show. */
  readonly current: number;
  /** Number of steps the tour can show (`steps.length` minus skipped steps). */
  readonly total: number;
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
  | { readonly type: "TARGET.NOT_FOUND"; readonly index: number }
  | {
      readonly type: "TARGETS.PROBED";
      readonly missing: readonly number[];
      readonly present?: readonly number[];
    };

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
    skipped: [],
  };
}

function addSkipped(skipped: readonly number[], index: number): readonly number[] {
  if (skipped.includes(index)) return skipped;

  return [...skipped, index].sort((a, b) => a - b);
}

function removeSkipped(skipped: readonly number[], index: number): readonly number[] {
  if (!skipped.includes(index)) return skipped;

  return skipped.filter((candidate) => candidate !== index);
}

function nextReachable(state: TourState, from: number, direction: 1 | -1): number | null {
  for (let i = from + direction; i >= 0 && i < state.steps.length; i += direction) {
    if (!state.skipped.includes(i)) return i;
  }

  return null;
}

export function isFirstStep(state: TourState): boolean {
  return nextReachable(state, state.index, -1) === null;
}

export function isLastStep(state: TourState): boolean {
  return hasStep(state, state.index) && nextReachable(state, state.index, 1) === null;
}

/** Position and total among the steps the tour can show, excluding skipped steps. */
export function tourProgress(state: TourState): TourProgress {
  const total = Math.max(0, state.steps.length - state.skipped.length);

  if (total === 0) return { index: 0, current: 0, total: 0 };

  let skippedBefore = 0;

  for (const skippedIndex of state.skipped) {
    if (skippedIndex < state.index) skippedBefore += 1;
  }

  const index = Math.min(Math.max(0, state.index - skippedBefore), total - 1);

  return { index, current: index + 1, total };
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
  const marked: TourState<Content> = { ...state, skipped: addSkipped(state.skipped, state.index) };
  const next = nextReachable(marked, marked.index, marked.direction);

  if (next !== null) return resolve(marked, next, marked.direction);

  if (marked.direction === -1) {
    const forward = nextReachable(marked, marked.index, 1);

    if (forward !== null) return resolve(marked, forward, 1);
  }

  return end(marked, "completed");
}

function applyProbed<Content>(
  state: TourState<Content>,
  missing: readonly number[],
  present?: readonly number[],
): TourState<Content> {
  if (!isRunning(state) || state.onTargetMissing !== "skip") return state;

  const next = new Set(state.skipped);

  if (present !== undefined) {
    for (const index of present) next.delete(index);
  }

  for (const index of missing) {
    // Never mark the step already on screen as skipped while it stays active.
    if (hasStep(state, index) && !(state.value === "active" && index === state.index))
      next.add(index);
  }

  const skipped = [...next].sort((a, b) => a - b);

  if (
    skipped.length === state.skipped.length &&
    skipped.every((value, i) => value === state.skipped[i])
  )
    return state;

  return { ...state, skipped };
}

function targetNotFound<Content>(state: TourState<Content>, index: number): TourState<Content> {
  if (state.value !== "resolving" || index !== state.index) return state;

  switch (state.onTargetMissing) {
    case "center":
      return { ...state, value: "active", centered: true };
    case "stop":
      return end(state, "not-found");
    case "skip":
      return skipMissing(state);
  }
}

function replaceSteps<Content>(
  state: TourState<Content>,
  steps: readonly TourStep<Content>[],
): TourState<Content> {
  const next = { ...state, steps, skipped: [] };

  if (!isRunning(state)) return next;

  if (steps.length === 0) return end(next, "dismissed");

  return resolve(next, Math.min(state.index, steps.length - 1), state.direction);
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

      return { ...resolve(state, index, 1), skipped: [], status: "started" };
    }

    case "STEP.NEXT": {
      if (!isRunning(state)) return state;

      const next = nextReachable(state, state.index, 1);

      return next === null ? end(state, "completed") : resolve(state, next, 1);
    }

    case "STEP.PREV": {
      if (!isRunning(state)) return state;

      const prev = nextReachable(state, state.index, -1);

      return prev === null ? state : resolve(state, prev, -1);
    }

    case "STEP.SET": {
      if (!isRunning(state) || !hasStep(state, event.index)) return state;

      return resolve(state, event.index, event.index < state.index ? -1 : 1);
    }

    case "SKIP":
      return isRunning(state) ? end(state, "skipped") : state;

    case "DISMISS":
      return isRunning(state) ? end(state, isLastStep(state) ? "completed" : "dismissed") : state;

    case "STEPS.SET":
      return replaceSteps(state, event.steps);

    case "TARGET.RESOLVED": {
      if (state.value !== "resolving" || event.index !== state.index) return state;

      return {
        ...state,
        value: "active",
        centered: state.steps[state.index]?.target === undefined,
        skipped: removeSkipped(state.skipped, state.index),
      };
    }

    case "TARGET.NOT_FOUND":
      return targetNotFound(state, event.index);

    case "TARGETS.PROBED":
      return applyProbed(state, event.missing, event.present);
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
