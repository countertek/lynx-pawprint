import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  initialTourState,
  tourProgress,
  tourReducer,
  type TourEvent,
  type TourState,
  type TourStatus,
  type TourStep,
} from "./tour";

const stepArb: fc.Arbitrary<TourStep<string>> = fc.record(
  {
    id: fc.string({ minLength: 1 }),
    target: fc.constantFrom("#new-note", "#note-2", "#tab-settings"),
  },
  { requiredKeys: ["id"] },
);

const stepsArb = fc.array(stepArb, { maxLength: 5 });

const indexArb = fc.integer({ min: -1, max: 6 });

const eventArb: fc.Arbitrary<TourEvent<string>> = fc.oneof(
  fc.record({ type: fc.constant("START" as const), index: indexArb }, { requiredKeys: ["type"] }),
  fc.constant({ type: "STEP.NEXT" as const }),
  fc.constant({ type: "STEP.PREV" as const }),
  fc.record({ type: fc.constant("STEP.SET" as const), index: indexArb }),
  fc.constant({ type: "SKIP" as const }),
  fc.constant({ type: "DISMISS" as const }),
  fc.record({ type: fc.constant("STEPS.SET" as const), steps: stepsArb }),
  fc.record({ type: fc.constant("TARGET.RESOLVED" as const), index: indexArb }),
  fc.record({ type: fc.constant("TARGET.NOT_FOUND" as const), index: indexArb }),
  fc.record(
    {
      type: fc.constant("TARGETS.PROBED" as const),
      missing: fc.array(indexArb, { maxLength: 5 }),
      present: fc.array(indexArb, { maxLength: 5 }),
    },
    { requiredKeys: ["type", "missing"] },
  ),
);

const missingArb = fc.constantFrom("skip" as const, "center" as const, "stop" as const);

function walk(
  steps: readonly TourStep<string>[],
  onTargetMissing: "skip" | "center" | "stop",
  events: readonly TourEvent<string>[],
  check: (before: TourState<string>, event: TourEvent<string>, after: TourState<string>) => void,
): void {
  let state = initialTourState(steps, onTargetMissing);

  for (const event of events) {
    const after = tourReducer(state, event);
    check(state, event, after);
    state = after;
  }
}

// The status a running tour must end with for each event, per the approved spec.
function endingStatus(
  before: TourState<string>,
  event: TourEvent<string>,
): readonly (TourStatus | null)[] {
  switch (event.type) {
    case "SKIP":
      return ["skipped"];
    case "DISMISS": {
      const hasReachableAfter = before.steps.some(
        (_step, i) => i > before.index && !before.skipped.includes(i),
      );

      return [hasReachableAfter ? "dismissed" : "completed"];
    }

    case "STEP.NEXT":
      return ["completed"];
    case "STEPS.SET":
      return ["dismissed"];
    case "TARGET.NOT_FOUND":
      return before.onTargetMissing === "stop" ? ["not-found"] : ["completed"];
    default:
      return [];
  }
}

describe("spec: the reducer keeps the tour consistent under any event order", () => {
  it("a running tour always points at a real step and reads started", () => {
    fc.assert(
      fc.property(stepsArb, missingArb, fc.array(eventArb, { maxLength: 40 }), (steps, m, events) =>
        walk(steps, m, events, (_before, _event, after) => {
          if (after.value === "inactive") {
            expect(after.status).not.toBe("started");
            expect(after.centered).toBe(false);
          } else {
            expect(after.status).toBe("started");
            expect(after.index).toBeGreaterThanOrEqual(0);
            expect(after.index).toBeLessThan(after.steps.length);
          }
        }),
      ),
    );
  });

  it("a tour ends only with the status its ending event names", () => {
    fc.assert(
      fc.property(stepsArb, missingArb, fc.array(eventArb, { maxLength: 40 }), (steps, m, events) =>
        walk(steps, m, events, (before, event, after) => {
          if (before.value !== "inactive" && after.value === "inactive")
            expect(endingStatus(before, event)).toContain(after.status);
        }),
      ),
    );
  });

  it("only a resolving step's own target answer shows it", () => {
    fc.assert(
      fc.property(stepsArb, missingArb, fc.array(eventArb, { maxLength: 40 }), (steps, m, events) =>
        walk(steps, m, events, (before, event, after) => {
          if (before.value !== "active" && after.value === "active") {
            expect(before.value).toBe("resolving");
            expect(event.type === "TARGET.RESOLVED" || event.type === "TARGET.NOT_FOUND").toBe(
              true,
            );
            expect("index" in event && event.index).toBe(before.index);
          }
        }),
      ),
    );
  });

  it("never changes the state or steps it is given", () => {
    fc.assert(
      fc.property(
        stepsArb,
        missingArb,
        fc.array(eventArb, { maxLength: 40 }),
        (steps, m, events) => {
          const frozen = Object.freeze(steps.map((step) => Object.freeze({ ...step })));
          const state = Object.freeze(initialTourState(frozen, m));

          // Frozen inputs make any write inside the reducer throw, since ES modules run strict.
          expect(() =>
            events.reduce((current, event) => {
              Object.freeze(current.skipped);

              return Object.freeze(tourReducer(current, event));
            }, state),
          ).not.toThrow();
        },
      ),
    );
  });

  it("keeps skipped indices sorted, unique, in bounds and progress consistent", () => {
    fc.assert(
      fc.property(stepsArb, missingArb, fc.array(eventArb, { maxLength: 40 }), (steps, m, events) =>
        walk(steps, m, events, (_before, _event, after) => {
          for (let i = 0; i < after.skipped.length; i += 1) {
            const index = after.skipped[i]!;

            expect(index).toBeGreaterThanOrEqual(0);
            expect(index).toBeLessThan(after.steps.length);

            if (i > 0) expect(index).toBeGreaterThan(after.skipped[i - 1]!);
          }

          if (after.value === "active") expect(after.skipped).not.toContain(after.index);

          const progress = tourProgress(after);

          expect(progress.total).toBe(after.steps.length - after.skipped.length);

          if (progress.total === 0) {
            expect(progress).toEqual({ index: 0, current: 0, total: 0 });
          } else {
            expect(progress.index).toBeGreaterThanOrEqual(0);
            expect(progress.index).toBeLessThan(progress.total);
            expect(progress.current).toBe(progress.index + 1);
          }
        }),
      ),
    );
  });
});
