import { describe, expect, it } from "vitest";
import { parsePlacement, place } from "./place";

// A 390 x 844 phone screen with the example notes screen's targets.
const phone = { width: 390, height: 844 };

const newNote = { x: 334, y: 54, width: 44, height: 44 };

const settingsTab = { x: 260, y: 790, width: 130, height: 54 };

const tooltip = { width: 280, height: 120 };

describe("spec: place() puts the tooltip on the preferred side", () => {
  it("puts the new-note tooltip below its button, shifted inside the right margin", () => {
    expect(place(newNote, tooltip, phone, { side: "bottom", gap: 10, margin: 8 })).toEqual({
      x: 102,
      y: 108,
      side: "bottom",
      arrow: 254,
    });
  });

  it("aligns to the target's start or end edge", () => {
    const button = { x: 100, y: 300, width: 60, height: 40 };

    expect(place(button, tooltip, phone, { side: "bottom", align: "start" }).x).toBe(100);
    const rightButton = { x: 300, y: 300, width: 60, height: 40 };

    expect(place(rightButton, tooltip, phone, { side: "bottom", align: "end" }).x).toBe(80);
  });

  it("places on the left with the arrow measured from the top", () => {
    const middle = { x: 300, y: 400, width: 40, height: 40 };
    const small = { width: 200, height: 80 };

    expect(place(middle, small, phone, { side: "left", gap: 10 })).toEqual({
      x: 90,
      y: 380,
      side: "left",
      arrow: 40,
    });
  });
});

describe("spec: place() flips to the opposite side, then the side with most room", () => {
  it("flips the settings-tab tooltip above the bottom tab", () => {
    expect(place(settingsTab, tooltip, phone, { side: "bottom", gap: 10, margin: 8 })).toEqual({
      x: 102,
      y: 660,
      side: "top",
      arrow: 223,
    });
  });

  it("falls back to the side with most room when neither the side nor its opposite fits", () => {
    const tallBar = { x: 20, y: 8, width: 60, height: 828 };
    const small = { width: 200, height: 80 };

    expect(place(tallBar, small, phone, { side: "top" }).side).toBe("right");
  });

  it("auto takes the roomiest side that fits", () => {
    const leftEdge = { x: 0, y: 400, width: 40, height: 40 };

    expect(place(leftEdge, { width: 200, height: 600 }, phone, { side: "auto" }).side).toBe(
      "right",
    );
  });
});

describe("spec: place() keeps the tooltip inside the viewport margin on every edge", () => {
  it("centres rather than drawing below a target scrolled past the top edge, off-screen", () => {
    const scrolledUp = { x: 40, y: -150, width: 300, height: 140 };

    expect(place(scrolledUp, tooltip, phone, { side: "bottom", gap: 10, margin: 8 }).side).toBe(
      "center",
    );
  });

  it("does not put a tooltip into the margin when the gap is smaller than the margin", () => {
    const topEdge = { x: 0, y: 0, width: 390, height: 2 };

    expect(place(topEdge, tooltip, phone, { side: "bottom", gap: 4, margin: 8 }).side).toBe(
      "center",
    );
  });
});

describe("spec: place() centres the tooltip when nothing fits", () => {
  it("centres a tooltip too big for any side", () => {
    const fullScreen = { x: 0, y: 0, width: 390, height: 844 };

    expect(place(fullScreen, tooltip, phone)).toEqual({
      x: 55,
      y: 362,
      side: "center",
      arrow: null,
    });
  });

  it("centres when the step asks for center", () => {
    expect(place(newNote, tooltip, phone, { side: "center" }).side).toBe("center");
  });
});

describe("spec: the arrow offset is clamped to the tooltip's straight edge", () => {
  it("stops the arrow at the padding when the target sits past the tooltip's corner", () => {
    const corner = { x: 384, y: 300, width: 6, height: 6 };

    expect(place(corner, tooltip, phone, { side: "bottom", arrowPadding: 12 }).arrow).toBe(268);
  });

  it("centres the arrow on a tooltip narrower than twice the padding", () => {
    expect(
      place(newNote, { width: 20, height: 20 }, phone, { side: "bottom", arrowPadding: 12 }).arrow,
    ).toBe(10);
  });
});

describe("spec: a step's placement names a side and alignment, auto or center", () => {
  it.each([
    ["top", { side: "top", align: "center" }],
    ["bottom-end", { side: "bottom", align: "end" }],
    ["left-start", { side: "left", align: "start" }],
    ["auto", { side: "auto", align: "center" }],
    ["center", { side: "center", align: "center" }],
  ] as const)("reads %s", (placement, expected) => {
    expect(parsePlacement(placement)).toEqual(expected);
  });
});
