import { afterEach, describe, expect, it, vi } from "vitest";
import {
  initialTourState,
  isFirstStep,
  isLastStep,
  settleBeforeShow,
  tourProgress,
  tourReducer,
  type OnTargetMissing,
  type TourEvent,
  type TourState,
  type TourStep,
} from "./tour";

// The example app's notes screen, as the approved spec names its three steps.
const notesTour: readonly TourStep<string>[] = [
  { id: "new-note", target: "#new-note", title: "Write a note", placement: "bottom-end" },
  { id: "note-2", target: "#note-2", title: "Open a note", interactive: true },
  { id: "settings", target: "#tab-settings", title: "Settings live here", placement: "top" },
];

function run(
  events: readonly TourEvent<string>[],
  onTargetMissing: OnTargetMissing = "skip",
  steps: readonly TourStep<string>[] = notesTour,
): TourState<string> {
  return events.reduce(tourReducer, initialTourState(steps, onTargetMissing));
}

const resolved = (index: number): TourEvent<string> => ({ type: "TARGET.RESOLVED", index });

const missing = (index: number): TourEvent<string> => ({ type: "TARGET.NOT_FOUND", index });

describe("spec: step flow with Zag's events (START, STEP.NEXT, STEP.PREV, STEP.SET)", () => {
  it("starts on the first step and waits for its target before showing it", () => {
    const state = run([{ type: "START" }]);

    expect(state).toMatchObject({ value: "resolving", index: 0, status: "started" });
  });

  it("shows a step once the caller resolves that step's target", () => {
    expect(run([{ type: "START" }, resolved(0)])).toMatchObject({
      value: "active",
      index: 0,
      centered: false,
    });
  });

  it("walks forward and back through the steps", () => {
    const state = run([
      { type: "START" },
      resolved(0),
      { type: "STEP.NEXT" },
      resolved(1),
      { type: "STEP.NEXT" },
      resolved(2),
      { type: "STEP.PREV" },
    ]);

    expect(state).toMatchObject({ value: "resolving", index: 1, direction: -1 });
  });

  it("completes the tour on STEP.NEXT from the last step", () => {
    const state = run([{ type: "START", index: 2 }, resolved(2), { type: "STEP.NEXT" }]);

    expect(state).toMatchObject({ value: "inactive", status: "completed" });
  });

  it("stays put on STEP.PREV from the first step", () => {
    const before = run([{ type: "START" }, resolved(0)]);

    expect(tourReducer(before, { type: "STEP.PREV" })).toBe(before);
  });

  it("jumps to a step with STEP.SET and ignores an index outside the tour", () => {
    const shown = run([{ type: "START" }, resolved(0)]);

    expect(tourReducer(shown, { type: "STEP.SET", index: 2 })).toMatchObject({
      value: "resolving",
      index: 2,
    });
    expect(tourReducer(shown, { type: "STEP.SET", index: 3 })).toBe(shown);
  });

  it("ignores START for a tour with no steps or an index past the end", () => {
    expect(run([{ type: "START" }], "skip", [])).toMatchObject({ value: "inactive", status: null });
    expect(run([{ type: "START", index: 3 }])).toMatchObject({ value: "inactive", status: null });
  });

  it("ignores a target answer meant for a step the tour already left", () => {
    const state = run([{ type: "START" }, resolved(0), { type: "STEP.NEXT" }, resolved(0)]);

    expect(state).toMatchObject({ value: "resolving", index: 1 });
  });
});

describe("spec: SKIP and DISMISS end the tour, DISMISS on the last step completes it", () => {
  it("ends as skipped on SKIP", () => {
    expect(run([{ type: "START" }, resolved(0), { type: "SKIP" }])).toMatchObject({
      value: "inactive",
      status: "skipped",
    });
  });

  it("ends as dismissed on DISMISS before the last step", () => {
    expect(run([{ type: "START" }, resolved(0), { type: "DISMISS" }])).toMatchObject({
      value: "inactive",
      status: "dismissed",
    });
  });

  it("ends as completed on DISMISS from the last step", () => {
    expect(run([{ type: "START", index: 2 }, resolved(2), { type: "DISMISS" }])).toMatchObject({
      value: "inactive",
      status: "completed",
    });
  });

  it("ignores step events while no tour runs", () => {
    const idle = initialTourState(notesTour);

    for (const type of ["STEP.NEXT", "STEP.PREV", "SKIP", "DISMISS"] as const)
      expect(tourReducer(idle, { type })).toBe(idle);
  });
});

describe("spec: a step without a target is a centred dialog", () => {
  it("shows a target-less step centred", () => {
    const steps: readonly TourStep<string>[] = [{ id: "welcome", title: "Welcome" }, notesTour[0]!];

    expect(run([{ type: "START" }, resolved(0)], "skip", steps)).toMatchObject({
      value: "active",
      centered: true,
    });
  });
});

describe("spec: a missing target follows onTargetMissing (skip, center or stop)", () => {
  it("skip moves on to the next step", () => {
    expect(run([{ type: "START" }, missing(0)], "skip")).toMatchObject({
      value: "resolving",
      index: 1,
    });
  });

  it("skip keeps going backward when the tour was moving back", () => {
    const state = run(
      [{ type: "START", index: 2 }, resolved(2), { type: "STEP.PREV" }, missing(1)],
      "skip",
    );

    expect(state).toMatchObject({ value: "resolving", index: 0, direction: -1 });
  });

  it("skip turns forward when moving back runs out of steps", () => {
    const state = run(
      [{ type: "START", index: 1 }, resolved(1), { type: "STEP.PREV" }, missing(0)],
      "skip",
    );

    expect(state).toMatchObject({ value: "resolving", index: 1, direction: 1 });
  });

  it("skip past a missing last step completes the tour", () => {
    expect(run([{ type: "START", index: 2 }, missing(2)], "skip")).toMatchObject({
      value: "inactive",
      status: "completed",
    });
  });

  it("center shows the step as a centred dialog", () => {
    expect(run([{ type: "START" }, missing(0)], "center")).toMatchObject({
      value: "active",
      index: 0,
      centered: true,
    });
  });

  it("stop ends the tour as not-found", () => {
    expect(run([{ type: "START" }, missing(0)], "stop")).toMatchObject({
      value: "inactive",
      status: "not-found",
    });
  });
});

describe("spec: STEPS.SET replaces the steps", () => {
  it("re-resolves the current step, clamped to the new list", () => {
    const state = run([
      { type: "START", index: 2 },
      resolved(2),
      { type: "STEPS.SET", steps: notesTour.slice(0, 2) },
    ]);

    expect(state).toMatchObject({ value: "resolving", index: 1 });
    expect(state.steps).toHaveLength(2);
  });

  it("ends a running tour as dismissed when every step is removed", () => {
    expect(run([{ type: "START" }, resolved(0), { type: "STEPS.SET", steps: [] }])).toMatchObject({
      value: "inactive",
      status: "dismissed",
    });
  });
});

describe("spec: async beforeShow waits at most 3 s", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports none for a step without beforeShow", async () => {
    await expect(settleBeforeShow(notesTour[0]!)).resolves.toBe("none");
  });

  it("reports ready when beforeShow resolves", async () => {
    await expect(settleBeforeShow({ id: "a", beforeShow: async () => {} })).resolves.toBe("ready");
  });

  it("reports failed when beforeShow rejects or throws", async () => {
    await expect(
      settleBeforeShow({ id: "a", beforeShow: () => Promise.reject(new Error("no data")) }),
    ).resolves.toBe("failed");
    await expect(
      settleBeforeShow({
        id: "b",
        beforeShow: () => {
          throw new Error("sync throw");
        },
      }),
    ).resolves.toBe("failed");
  });

  it("gives up after 3000 ms when beforeShow never settles", async () => {
    vi.useFakeTimers();
    const outcome = settleBeforeShow({ id: "a", beforeShow: () => new Promise<void>(() => {}) });

    await vi.advanceTimersByTimeAsync(2999);
    let settled = false;
    void outcome.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await expect(outcome).resolves.toBe("timeout");
  });
});

describe("goal: progress counts only reachable steps when targets are skipped", () => {
  // 7-step Desk-like tour where indices 1 (sidebar) and 6 (account) are missing on a phone.
  const deskSteps: readonly TourStep<string>[] = [
    { id: "welcome", title: "Welcome" },
    { id: "menu", target: "#desk-menu", title: "Menu" },
    { id: "tabs", target: "#desk-tabs", title: "Tabs" },
    { id: "new-booking", target: "#desk-new", title: "New booking" },
    { id: "search", target: "#desk-search", title: "Search" },
    { id: "bell", target: "#desk-bell", title: "Notifications" },
    { id: "account", target: "#desk-account", title: "Account" },
  ];

  it("reports 1 of 5 through 5 of 5 when 2 of 7 targets are missing, and jumps over them", () => {
    let state = run(
      [{ type: "START" }, { type: "TARGETS.PROBED", missing: [1, 6] }, resolved(0)],
      "skip",
      deskSteps,
    );

    expect(tourProgress(state)).toEqual({ index: 0, current: 1, total: 5 });
    expect(isFirstStep(state)).toBe(true);
    expect(isLastStep(state)).toBe(false);

    state = tourReducer(state, { type: "STEP.NEXT" });
    expect(state).toMatchObject({ value: "resolving", index: 2 });
    state = tourReducer(state, resolved(2));
    expect(tourProgress(state)).toEqual({ index: 1, current: 2, total: 5 });
    expect(isFirstStep(state)).toBe(false);

    state = tourReducer(state, { type: "STEP.PREV" });
    expect(state).toMatchObject({ value: "resolving", index: 0, direction: -1 });

    state = [
      resolved(0),
      { type: "STEP.NEXT" as const },
      resolved(2),
      { type: "STEP.NEXT" as const },
      resolved(3),
      { type: "STEP.NEXT" as const },
      resolved(4),
      { type: "STEP.NEXT" as const },
      resolved(5),
    ].reduce(tourReducer, state);

    expect(tourProgress(state)).toEqual({ index: 4, current: 5, total: 5 });
    expect(isLastStep(state)).toBe(true);

    expect(tourReducer(state, { type: "STEP.NEXT" })).toMatchObject({
      value: "inactive",
      status: "completed",
    });
    expect(tourReducer(state, { type: "DISMISS" })).toMatchObject({
      value: "inactive",
      status: "completed",
    });
  });

  it("treats the first reachable step as first when leading steps are missing", () => {
    const state = run([{ type: "START" }, missing(0), resolved(1)], "skip");

    expect(state.skipped).toEqual([0]);
    expect(tourProgress(state)).toEqual({ index: 0, current: 1, total: 2 });
    expect(isFirstStep(state)).toBe(true);
    expect(tourReducer(state, { type: "STEP.PREV" })).toBe(state);
  });

  it("drops a step discovered missing mid-tour from the progress total", () => {
    const state = run(
      [{ type: "START" }, resolved(0), { type: "STEP.NEXT" }, missing(1), resolved(2)],
      "skip",
    );

    expect(state.skipped).toEqual([1]);
    expect(tourProgress(state)).toEqual({ index: 1, current: 2, total: 2 });
    expect(isLastStep(state)).toBe(true);
  });

  it("restores steps marked present by a later probe and never marks the active step skipped", () => {
    let state = run(
      [{ type: "START" }, { type: "TARGETS.PROBED", missing: [1, 6] }, resolved(0)],
      "skip",
      deskSteps,
    );

    state = tourReducer(state, { type: "TARGETS.PROBED", missing: [0], present: [1, 6] });
    expect(state.skipped).toEqual([]);
    expect(tourProgress(state)).toEqual({ index: 0, current: 1, total: 7 });
  });

  it("ignores TARGETS.PROBED under center and stop rules, keeping full progress counts", () => {
    for (const rule of ["center", "stop"] as const) {
      const state = run(
        [{ type: "START" }, { type: "TARGETS.PROBED", missing: [1, 2] }, resolved(0)],
        rule,
      );

      expect(state.skipped).toEqual([]);
      expect(tourProgress(state)).toEqual({ index: 0, current: 1, total: 3 });
    }
  });

  it("resets skipped steps on START and STEPS.SET", () => {
    const withSkipped = run(
      [{ type: "START" }, { type: "TARGETS.PROBED", missing: [1] }, resolved(0)],
      "skip",
    );

    expect(tourReducer(withSkipped, { type: "START" }).skipped).toEqual([]);
    expect(tourReducer(withSkipped, { type: "STEPS.SET", steps: notesTour }).skipped).toEqual([]);
  });

  it("un-skips a step if STEP.SET jumps to it and its target resolves", () => {
    const state = run(
      [
        { type: "START" },
        { type: "TARGETS.PROBED", missing: [1] },
        resolved(0),
        { type: "STEP.SET", index: 1 },
        resolved(1),
      ],
      "skip",
    );

    expect(state.skipped).toEqual([]);
    expect(tourProgress(state)).toEqual({ index: 1, current: 2, total: 3 });
  });
});
