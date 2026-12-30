import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { place, type Rect, type Side, type Size } from "./place";

const MARGIN = 8;

const GAP = 10;

const ARROW_PADDING = 12;

const viewportArb: fc.Arbitrary<Size> = fc.record({
  width: fc.integer({ min: 320, max: 1920 }),
  height: fc.integer({ min: 480, max: 1200 }),
});

const caseArb = viewportArb.chain((viewport) =>
  fc.record({
    viewport: fc.constant(viewport),
    // Targets may sit partly or wholly past any viewport edge, as when scrolled away.
    target: fc.record({
      x: fc.integer({ min: -400, max: viewport.width + 100 }),
      y: fc.integer({ min: -400, max: viewport.height + 100 }),
      width: fc.integer({ min: 1, max: 400 }),
      height: fc.integer({ min: 1, max: 400 }),
    }),
    tooltip: fc.record({
      width: fc.integer({ min: 40, max: 480 }),
      height: fc.integer({ min: 40, max: 400 }),
    }),
    side: fc.constantFrom<Side>("top", "bottom", "left", "right"),
    align: fc.constantFrom("start" as const, "center" as const, "end" as const),
  }),
);

const options = (side: Side, align: "start" | "center" | "end") => ({
  side,
  align,
  gap: GAP,
  margin: MARGIN,
  arrowPadding: ARROW_PADDING,
});

// The tooltip box a side would give before any shift along that side, per the spec's rule:
// a gap away from the target, and it fits only if it lies inside the viewport margin.
function fits(side: Side, target: Rect, tooltip: Size, viewport: Size): boolean {
  const boxes: Record<Side, readonly [number, number, number, number, number]> = {
    top: [
      target.y - GAP - tooltip.height,
      target.y - GAP,
      viewport.height,
      tooltip.width,
      viewport.width,
    ],
    bottom: [
      target.y + target.height + GAP,
      target.y + target.height + GAP + tooltip.height,
      viewport.height,
      tooltip.width,
      viewport.width,
    ],
    left: [
      target.x - GAP - tooltip.width,
      target.x - GAP,
      viewport.width,
      tooltip.height,
      viewport.height,
    ],
    right: [
      target.x + target.width + GAP,
      target.x + target.width + GAP + tooltip.width,
      viewport.width,
      tooltip.height,
      viewport.height,
    ],
  };

  const [low, high, span, cross, crossSpan] = boxes[side];

  return low >= MARGIN && high <= span - MARGIN && cross + 2 * MARGIN <= crossSpan;
}

const OPPOSITE = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;

describe("spec: place() keeps the tooltip on screen and off the target", () => {
  it("a placed tooltip stays inside the viewport margin", () => {
    fc.assert(
      fc.property(caseArb, ({ viewport, target, tooltip, side, align }) => {
        const result = place(target, tooltip, viewport, options(side, align));

        if (result.side === "center") return;

        expect(result.x).toBeGreaterThanOrEqual(MARGIN);
        expect(result.y).toBeGreaterThanOrEqual(MARGIN);
        expect(result.x + tooltip.width).toBeLessThanOrEqual(viewport.width - MARGIN);
        expect(result.y + tooltip.height).toBeLessThanOrEqual(viewport.height - MARGIN);
      }),
    );
  });

  it("a placed tooltip sits exactly the gap away from the target on its side", () => {
    fc.assert(
      fc.property(caseArb, ({ viewport, target, tooltip, side, align }) => {
        const result = place(target, tooltip, viewport, options(side, align));

        const distance = {
          top: target.y - (result.y + tooltip.height),
          bottom: result.y - (target.y + target.height),
          left: target.x - (result.x + tooltip.width),
          right: result.x - (target.x + target.width),
          center: GAP,
        }[result.side];

        expect(distance).toBe(GAP);
      }),
    );
  });

  it("the arrow stays on the straight edge of the tooltip", () => {
    fc.assert(
      fc.property(caseArb, ({ viewport, target, tooltip, side, align }) => {
        const result = place(target, tooltip, viewport, options(side, align));

        if (result.arrow === null) return;

        const edge =
          result.side === "top" || result.side === "bottom" ? tooltip.width : tooltip.height;

        expect(result.arrow).toBeGreaterThanOrEqual(ARROW_PADDING);
        expect(result.arrow).toBeLessThanOrEqual(edge - ARROW_PADDING);
      }),
    );
  });
});

describe("spec: place() tries the preferred side, then its opposite, then centres only when nothing fits", () => {
  it("takes the preferred side whenever it fits", () => {
    fc.assert(
      fc.property(caseArb, ({ viewport, target, tooltip, side, align }) => {
        fc.pre(fits(side, target, tooltip, viewport));

        expect(place(target, tooltip, viewport, options(side, align)).side).toBe(side);
      }),
    );
  });

  it("takes the opposite side when only it fits of the two", () => {
    fc.assert(
      fc.property(caseArb, ({ viewport, target, tooltip, side, align }) => {
        fc.pre(
          !fits(side, target, tooltip, viewport) && fits(OPPOSITE[side], target, tooltip, viewport),
        );

        expect(place(target, tooltip, viewport, options(side, align)).side).toBe(OPPOSITE[side]);
      }),
    );
  });

  it("centres exactly when no side fits", () => {
    fc.assert(
      fc.property(caseArb, ({ viewport, target, tooltip, side, align }) => {
        const anyFits = (["top", "bottom", "left", "right"] as const).some((s) =>
          fits(s, target, tooltip, viewport),
        );

        expect(place(target, tooltip, viewport, options(side, align)).side === "center").toBe(
          !anyFits,
        );
      }),
    );
  });
});
