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
    target: fc
      .record({
        x: fc.integer({ min: 0, max: viewport.width - 1 }),
        y: fc.integer({ min: 0, max: viewport.height - 1 }),
      })
      .chain(({ x, y }) =>
        fc.record({
          x: fc.constant(x),
          y: fc.constant(y),
          width: fc.integer({ min: 1, max: viewport.width - x }),
          height: fc.integer({ min: 1, max: viewport.height - y }),
        }),
      ),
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

function fits(side: Side, target: Rect, tooltip: Size, viewport: Size): boolean {
  const vertical = side === "top" || side === "bottom";
  const room = {
    top: target.y,
    bottom: viewport.height - target.y - target.height,
    left: target.x,
    right: viewport.width - target.x - target.width,
  }[side];
  const main = vertical ? tooltip.height : tooltip.width;
  const cross = vertical ? tooltip.width : tooltip.height;

  return (
    room >= main + GAP + MARGIN &&
    cross + 2 * MARGIN <= (vertical ? viewport.width : viewport.height)
  );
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
