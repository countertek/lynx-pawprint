import { act, fireEvent, render } from "@lynx-js/react/testing-library";
import type { ReactNode } from "@lynx-js/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Rect, TourStatus } from "../core/index";
import { focusAndAnnounce } from "./accessibility";
import { memoryStorage } from "./storage";
import { TourProvider, useTour } from "./TourProvider";
import type { Measurer, TourApi, TourDefinition, TourStorage } from "./types";

// Render tests for the approved design's ReactLynx layer, with the measurer swapped for a fake
// one as the design's test plan names. The rects are the notes example's real readings on a
// 412 x 839 web viewport.

vi.mock("./accessibility", () => ({ focusAndAnnounce: vi.fn() }));

beforeEach(() => {
  vi.mocked(focusAndAnnounce).mockClear();
});

const VIEWPORT = { left: 0, top: 0, width: 412, height: 839 };

const READINGS: Readonly<Record<string, Rect>> = {
  "#new-note": { x: 326.8125, y: 16, width: 69.1875, height: 34 },
  "#note-2": { x: 16, y: 158, width: 380, height: 67 },
  "#tab-settings": { x: 274.671875, y: 795, width: 137.328125, height: 44 },
};

const NOTES_TOUR: TourDefinition = {
  id: "notes-intro",
  version: 1,
  steps: [
    { id: "new-note", target: "#new-note", title: "Write a note", placement: "bottom-end" },
    { id: "note-2", target: "#note-2", title: "Open a note", interactive: true },
    { id: "settings", target: "#tab-settings", title: "Settings live here", placement: "bottom" },
  ],
};

function fakeMeasurer(readings: Readonly<Record<string, Rect>>): Measurer & { calls: string[] } {
  const calls: string[] = [];

  return {
    calls,
    measure(target, { scroll }) {
      calls.push(`${target}${scroll ? " scroll" : ""}`);

      return Promise.resolve(readings[target] ?? null);
    },
  };
}

interface Harness {
  readonly tour: () => TourApi;
  readonly statuses: TourStatus[];
  readonly container: Element;
}

function mount(
  tours: readonly TourDefinition[],
  measurer: Measurer,
  storage: TourStorage = memoryStorage(),
): Harness {
  let current: TourApi | null = null;
  const statuses: TourStatus[] = [];

  function Probe(): ReactNode {
    current = useTour();

    return <view />;
  }

  const { container } = render(
    <TourProvider
      tours={tours}
      measurer={measurer}
      storage={storage}
      onStatusChange={(status) => statuses.push(status)}
    >
      <Probe />
    </TourProvider>,
  );

  return {
    container,
    statuses,
    tour: () => {
      if (current === null) throw new Error("the probe did not render");

      return current;
    },
  };
}

/** Lets the async measure resolve and the provider re-render. */
async function settle(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

function query(container: Element, selector: string): Element {
  const element = container.querySelector(selector);

  if (element === null) throw new Error(`nothing matches ${selector}`);

  return element;
}

/** The element's inline style as numbers: px lengths and opacity. jsdom keeps 3 decimals. */
function styleOf(element: Element): Record<string, number> {
  const style: Record<string, number> = {};

  for (const declaration of (element.getAttribute("style") ?? "").split(";")) {
    const [name, ...value] = declaration.split(":");
    const number = Number.parseFloat(value.join(":"));

    if (name !== undefined && name.trim() !== "" && Number.isFinite(number))
      style[name.trim()] = number;
  }

  return style;
}

function expectBox(element: Element, want: Readonly<Record<string, number>>): void {
  const got = styleOf(element);

  for (const [name, value] of Object.entries(want)) expect(got[name], name).toBeCloseTo(value, 2);
}

async function layOut(
  container: Element,
  selector: string,
  size: { width: number; height: number },
) {
  await act(async () => {
    fireEvent.layoutchange(query(container, selector), {
      detail: { left: 0, top: 0, ...size },
    });
  });
}

async function startAndLayOut(harness: Harness, tooltip = { width: 320, height: 121 }) {
  await act(async () => harness.tour().start("notes-intro"));
  await settle();
  await layOut(harness.container, ".pawprint-root", VIEWPORT);
  await layOut(harness.container, "#pawprint-tooltip", tooltip);
}

describe("TourProvider and TourOverlay", () => {
  it("draws the spotlight on the measured rect and places the tooltip below it", async () => {
    const measurer = fakeMeasurer(READINGS);
    const harness = mount([NOTES_TOUR], measurer);

    await startAndLayOut(harness);

    expectBox(query(harness.container, ".pawprint-spotlight"), {
      left: 326.8125,
      top: 16,
      width: 69.1875,
      height: 34,
    });

    // Read from the same step on the web example: bottom-end puts the tooltip's right edge on
    // the grown hole's right edge (396 + 6 - 320 = 82), and 10 px below it (50 + 6 + 10 = 66).
    const tooltip = query(harness.container, "#pawprint-tooltip");

    expectBox(tooltip, { left: 82, top: 66, opacity: 1 });
    expect(tooltip.getAttribute("data-side")).toBe("bottom");
    expect(query(harness.container, ".pawprint-progress").textContent).toBe("1 of 3");
    expect(measurer.calls).toEqual(["#new-note scroll"]);
    expect(focusAndAnnounce).toHaveBeenCalledWith("pawprint-tooltip", "Write a note. 1 of 3");
  });

  it("moves to each step's target and completes on the last step's Done", async () => {
    const harness = mount([NOTES_TOUR], fakeMeasurer(READINGS));

    await startAndLayOut(harness);
    await act(async () => harness.tour().next());
    await settle();

    expectBox(query(harness.container, ".pawprint-spotlight"), {
      left: 16,
      top: 158,
      width: 380,
      height: 67,
    });

    await act(async () => harness.tour().next());
    await settle();

    expectBox(query(harness.container, ".pawprint-spotlight"), { left: 274.671875, top: 795 });
    expect(query(harness.container, "#pawprint-next").textContent).toBe("Done");

    await act(async () => {
      fireEvent.tap(query(harness.container, "#pawprint-next"));
    });

    expect(harness.container.querySelector(".pawprint-root")).toBeNull();
    expect(harness.statuses).toEqual(["started", "completed"]);
  });

  it("leaves the hole open only on an interactive step", async () => {
    const harness = mount([NOTES_TOUR], fakeMeasurer(READINGS));

    await startAndLayOut(harness);

    expect(harness.container.querySelector(".pawprint-hole-cover")).not.toBeNull();

    await act(async () => harness.tour().next());
    await settle();

    expect(harness.tour().step?.id).toBe("note-2");
    expect(harness.container.querySelector(".pawprint-hole-cover")).toBeNull();
  });

  it("skips a step whose target is missing under the default rule", async () => {
    const { "#new-note": _missing, ...rest } = READINGS;
    const harness = mount([NOTES_TOUR], fakeMeasurer(rest));

    await act(async () => harness.tour().start("notes-intro"));
    await settle();
    await settle();

    expect(harness.tour().step?.id).toBe("note-2");
    expect(harness.tour().progressText).toBe("2 of 3");
  });

  it("shows a step without a target as a centred dialog over a full backdrop", async () => {
    const harness = mount(
      [{ id: "welcome", steps: [{ id: "hello", title: "Welcome" }] }],
      fakeMeasurer(READINGS),
    );

    await act(async () => harness.tour().start("welcome"));
    await settle();
    await layOut(harness.container, ".pawprint-root", VIEWPORT);
    await layOut(harness.container, "#pawprint-tooltip", { width: 320, height: 100 });

    expect(harness.container.querySelector(".pawprint-spotlight")).toBeNull();
    expect(harness.container.querySelector(".pawprint-backdrop")).not.toBeNull();
    // Centred in 412 x 839: (412 - 320) / 2 = 46 and (839 - 100) / 2 = 369.5.
    expectBox(query(harness.container, "#pawprint-tooltip"), { left: 46, top: 369.5 });
  });

  it("records the ending in storage under tourId@version, so startIfUnseen does not start it again", async () => {
    const storage = memoryStorage();
    const harness = mount([NOTES_TOUR], fakeMeasurer(READINGS), storage);

    const started: boolean[] = [];

    await act(async () => {
      started.push(await harness.tour().startIfUnseen("notes-intro"));
    });
    await settle();
    await act(async () => harness.tour().skip());

    expect(await storage.get("notes-intro@1")).toBe("skipped");

    await act(async () => {
      started.push(await harness.tour().startIfUnseen("notes-intro"));
    });

    expect(started).toEqual([true, false]);
    expect(harness.tour().state.value).toBe("inactive");
  });

  it("handleBack dismisses a showing tour and reports whether it did", async () => {
    const harness = mount([NOTES_TOUR], fakeMeasurer(READINGS));

    expect(harness.tour().handleBack()).toBe(false);

    await startAndLayOut(harness);

    let handled: boolean | undefined;

    await act(async () => {
      handled = harness.tour().handleBack();
    });

    expect(handled).toBe(true);
    expect(harness.container.querySelector(".pawprint-root")).toBeNull();
    expect(harness.statuses).toEqual(["started", "dismissed"]);
  });

  it("remeasure() moves the spotlight to the target's new rect without scrolling", async () => {
    const readings = { ...READINGS };
    const measurer = fakeMeasurer(readings);
    const harness = mount([NOTES_TOUR], measurer);

    await startAndLayOut(harness);
    readings["#new-note"] = { x: 300, y: 20, width: 69.1875, height: 34 };
    await act(async () => harness.tour().remeasure());
    await settle();

    expectBox(query(harness.container, ".pawprint-spotlight"), { left: 300, top: 20 });
    expect(measurer.calls).toEqual(["#new-note scroll", "#new-note"]);
  });
});
