import { act, fireEvent, render } from "@lynx-js/react/testing-library";
import type { ReactNode } from "@lynx-js/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Rect, TourStatus } from "../core/index";
import { memoryStorage } from "./storage";
import { EXIT_MS } from "./TourOverlay";
import { TourProvider, useTour } from "./TourProvider";
import type { TourProviderProps } from "./TourProvider";
import type { Measurer, TourApi, TourDefinition, TourStorage } from "./types";

// Render tests for the approved design's ReactLynx layer, with the measurer swapped for a fake
// one as the design's test plan names. The rects are the notes example's real readings on a
// 412 x 839 web viewport.

interface LynxTestHost {
  accessibilityAnnounce?:
    | ((options: { content: string }, callback: () => void) => void)
    | undefined;
  __globalProps?: unknown;
}

const announcements: { readonly elementId: string; readonly text: string }[] = [];

function liveHost(): typeof lynx & LynxTestHost {
  return lynx;
}

let savedAnnounce: LynxTestHost["accessibilityAnnounce"];

beforeEach(() => {
  announcements.length = 0;
  const host = liveHost();

  savedAnnounce = host.accessibilityAnnounce;

  let focusedId = "";
  const original = host.createSelectorQuery.bind(host);

  vi.spyOn(host, "createSelectorQuery").mockImplementation(() => {
    const selectorQuery = original();

    selectorQuery.select = (selector: string) => {
      const ref = original().select(selector);

      ref.invoke = () => {
        focusedId = selector.replace(/^#/, "");

        return selectorQuery;
      };

      return ref;
    };

    selectorQuery.exec = () => {};

    return selectorQuery;
  });

  host.accessibilityAnnounce = ({ content }) => {
    announcements.push({ elementId: focusedId, text: content });
  };
});

afterEach(() => {
  liveHost().accessibilityAnnounce = savedAnnounce;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const VIEWPORT = { left: 0, top: 0, width: 412, height: 839 };

const READINGS = {
  "#new-note": { x: 326.8125, y: 16, width: 69.1875, height: 34 },
  "#note-2": { x: 16, y: 158, width: 380, height: 67 },
  "#tab-settings": { x: 274.671875, y: 795, width: 137.328125, height: 44 },
} satisfies Readonly<Record<string, Rect>>;

const NOTES_TOUR: TourDefinition = {
  id: "notes-intro",
  version: 1,
  steps: [
    { id: "new-note", target: "#new-note", title: "Write a note", placement: "bottom-end" },
    { id: "note-2", target: "#note-2", title: "Open a note", interactive: true },
    { id: "settings", target: "#tab-settings", title: "Settings live here", placement: "bottom" },
  ],
};

function isRectMap(
  readings: Readonly<Record<string, Rect>> | ReadonlyMap<string, Rect>,
): readings is ReadonlyMap<string, Rect> {
  return readings instanceof Map;
}

function fakeMeasurer(
  readings: Readonly<Record<string, Rect>> | ReadonlyMap<string, Rect>,
): Measurer & { calls: string[] } {
  const calls: string[] = [];

  return {
    calls,
    measure(target, { scroll }) {
      calls.push(`${target}${scroll ? " scroll" : ""}`);

      const rect = isRectMap(readings) ? readings.get(target) : readings[target];

      return Promise.resolve(rect ?? null);
    },
  };
}

/** A measurer whose answers the test hands out one at a time, in any order. */
function heldMeasurer(): Measurer & {
  readonly pending: {
    readonly target: string;
    readonly scroll: boolean;
    readonly answer: (rect: Rect | null) => void;
  }[];
  /** Answers every pending non-scroll probe call from `readings`. */
  readonly answerProbes: (readings: Readonly<Record<string, Rect>>) => void;
} {
  const pending: {
    target: string;
    scroll: boolean;
    answer: (rect: Rect | null) => void;
  }[] = [];

  return {
    pending,
    measure(target, { scroll }) {
      return new Promise((resolve) => pending.push({ target, scroll, answer: resolve }));
    },
    answerProbes(readings) {
      for (const call of pending) {
        if (!call.scroll) call.answer(readings[call.target] ?? null);
      }
    },
  };
}

interface Harness {
  readonly tour: () => TourApi;
  readonly statuses: TourStatus[];
  readonly container: Element;
  /** Renders the provider again with fresh, equal adapter objects, as an inline prop would. */
  readonly rerenderWith: (measurer: Measurer, storage: TourStorage) => void;
}

function mount(
  tours: readonly TourDefinition[],
  measurer: Measurer,
  storage: TourStorage = memoryStorage(),
  extra: Partial<TourProviderProps> = {},
): Harness {
  let current: TourApi | null = null;
  const statuses: TourStatus[] = [];

  function Probe(): ReactNode {
    current = useTour();

    return <view />;
  }

  const tree = (m: Measurer, s: TourStorage): ReactNode => (
    <TourProvider
      tours={tours}
      measurer={m}
      storage={s}
      onStatusChange={(status) => statuses.push(status)}
      {...extra}
    >
      <Probe />
    </TourProvider>
  );

  const { container, rerender } = render(tree(measurer, storage));

  return {
    container,
    statuses,
    rerenderWith: (m, s) => rerender(tree(m, s)),
    tour: () => {
      if (current === null) throw new Error("the probe did not render");

      return current;
    },
  };
}

/** Waits out an ended tour's fade, after which the overlay is gone. */
async function afterExit(): Promise<void> {
  await act(async () => {
    vi.advanceTimersByTime(EXIT_MS + 20);
  });
}

/** Lets async probes and measures resolve and the provider re-render. */
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
  });
}

function query(container: Element, selector: string): Element {
  const element = container.querySelector(selector);

  if (element === null) throw new Error(`nothing matches ${selector}`);

  return element;
}

/** The element's inline style as numbers: px lengths and opacity. jsdom keeps 3 decimals. */
function styleOf(element: Element): Map<string, number> {
  const style = new Map<string, number>();

  for (const declaration of (element.getAttribute("style") ?? "").split(";")) {
    const [name, ...value] = declaration.split(":");
    const number = Number.parseFloat(value.join(":"));

    if (name !== undefined && name.trim() !== "" && Number.isFinite(number)) {
      style.set(name.trim(), number);
    }
  }

  return style;
}

function expectBox(element: Element, want: Readonly<Record<string, number>>): void {
  const got = styleOf(element);

  for (const [name, value] of Object.entries(want)) {
    expect(got.get(name), name).toBeCloseTo(value, 2);
  }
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
  await act(async () => {
    harness.tour().start("notes-intro");
  });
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
    expect(measurer.calls).toEqual(["#new-note scroll", "#note-2", "#tab-settings"]);
    expect(announcements).toEqual([
      { elementId: "pawprint-tooltip", text: "Write a note. 1 of 3" },
    ]);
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

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => {
      fireEvent.tap(query(harness.container, "#pawprint-next"));
    });
    await afterExit();

    expect(harness.container.querySelector(".pawprint-root")).toBeNull();
    expect(harness.statuses).toEqual(["started", "completed"]);
  });

  // iOS and Android Lynx ignore var() in an inline style, so a themed colour set there drew no
  // dim and no ring in Lynx Explorer; the theme variables belong in the stylesheet only.
  it("puts no var() in any inline style of the running overlay", async () => {
    const harness = mount([NOTES_TOUR], fakeMeasurer(READINGS));

    await startAndLayOut(harness);

    const styled = [...harness.container.querySelectorAll("[style]")];

    expect(styled.length).toBeGreaterThan(0);
    expect(
      styled.flatMap((element) => {
        const style = element.getAttribute("style");

        return style?.includes("var(") ? [style] : [];
      }),
    ).toEqual([]);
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

  it("skips a step whose target is missing under the default rule and counts only reachable steps", async () => {
    const { "#new-note": _missing, ...rest } = READINGS;
    const harness = mount([NOTES_TOUR], fakeMeasurer(rest));

    await act(async () => {
      harness.tour().start("notes-intro");
    });
    await settle();
    await settle();

    expect(harness.tour().step?.id).toBe("note-2");
    expect(harness.tour().progressText).toBe("1 of 2");
    expect(harness.container.querySelector("#pawprint-back")).toBeNull();
  });

  it("shows a step without a target as a centred dialog over a full backdrop", async () => {
    const harness = mount(
      [{ id: "welcome", steps: [{ id: "hello", title: "Welcome" }] }],
      fakeMeasurer(READINGS),
    );

    await act(async () => {
      harness.tour().start("welcome");
    });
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

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => {
      handled = harness.tour().handleBack();
    });

    expect(handled).toBe(true);
    await afterExit();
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
    expect(measurer.calls).toEqual([
      "#new-note scroll",
      "#note-2",
      "#tab-settings",
      "#new-note",
      "#note-2",
      "#tab-settings",
    ]);
  });

  // The cases below are the review findings on this layer, each a bug the provider must not have.

  it("re-rendering with new but equal storage and measurer objects repeats no status, write or measure", async () => {
    const records = new Map<string, string>();
    const writes: string[] = [];

    const inlineStorage = (): TourStorage => ({
      get: (key) => Promise.resolve(records.get(key) ?? null),
      set: (key, value) => {
        writes.push(`${key}=${value}`);
        records.set(key, value);

        return Promise.resolve();
      },
    });

    const measurer = heldMeasurer();

    const inlineMeasurer = (): Measurer => ({
      measure: (target, options) => measurer.measure(target, options),
    });

    const harness = mount([NOTES_TOUR], inlineMeasurer(), inlineStorage());

    await act(async () => {
      harness.tour().start("notes-intro");
    });
    await settle();
    await act(async () => harness.rerenderWith(inlineMeasurer(), inlineStorage()));
    await settle();

    expect(measurer.pending.map((call) => call.target)).toEqual([
      "#new-note",
      "#note-2",
      "#tab-settings",
    ]);

    await act(async () => harness.tour().dismiss());
    await act(async () => harness.rerenderWith(inlineMeasurer(), inlineStorage()));
    await settle();

    expect(harness.statuses).toEqual(["started", "dismissed"]);
    expect(writes).toEqual(["notes-intro@1=dismissed"]);
  });

  // The flash the notes and room board tours showed between steps: the dim dropped and the
  // tooltip blanked while the next target was measured. The last hole and tooltip now stay up,
  // and the hole stays covered, since it is not the next step's target.
  it("keeps the dim, the last hole and the tooltip up while the next step resolves", async () => {
    const measurer = heldMeasurer();
    const harness = mount([NOTES_TOUR], measurer);

    await act(async () => {
      harness.tour().start("notes-intro");
    });
    await settle();
    await act(async () => {
      measurer.pending[0]?.answer(READINGS["#new-note"] ?? null);
      measurer.answerProbes(READINGS);
    });
    await settle();
    await layOut(harness.container, ".pawprint-root", VIEWPORT);
    await layOut(harness.container, "#pawprint-tooltip", { width: 320, height: 121 });

    await act(async () => harness.tour().next());
    await settle();

    expect(harness.tour().state.value).toBe("resolving");
    // The next step, #note-2, is interactive, yet the hole stays covered: it is still #new-note's.
    expect(harness.container.querySelector(".pawprint-hole-cover")).not.toBeNull();
    expect(harness.container.querySelector(".pawprint-backdrop")).toBeNull();
    expectBox(query(harness.container, ".pawprint-spotlight"), {
      left: 326.8125,
      top: 16,
      width: 69.1875,
      height: 34,
    });
    const frame = query(harness.container, ".pawprint-frame");
    const window = frame.ownerDocument.defaultView;

    if (window === null || !(frame instanceof window.HTMLElement))
      throw new Error("the frame has no inline style to read");

    // Frame borders to the grown hole: 16 - 6 = 10 on top, 839 - 56 = 783 below.
    expect([frame.style.borderTopWidth, frame.style.borderBottomWidth]).toEqual(["10px", "783px"]);
    expectBox(query(harness.container, "#pawprint-tooltip"), { left: 82, top: 66, opacity: 1 });
  });

  // A resolving step may be missing and skipped, so the tooltip keeps the shown step's words
  // until the next target resolves; a skipped step's title and progress never draw.
  it("keeps the shown step's content in the tooltip while the next step resolves", async () => {
    const measurer = heldMeasurer();
    const harness = mount([NOTES_TOUR], measurer);
    const text = (): string => query(harness.container, "#pawprint-tooltip").textContent ?? "";

    await act(async () => {
      harness.tour().start("notes-intro");
    });
    await settle();
    await act(async () => {
      measurer.pending[0]?.answer(READINGS["#new-note"] ?? null);
      measurer.answerProbes(READINGS);
    });
    await settle();
    await layOut(harness.container, ".pawprint-root", VIEWPORT);
    await layOut(harness.container, "#pawprint-tooltip", { width: 320, height: 121 });

    expect(text()).toContain("Write a note");
    expect(text()).toContain("1 of 3");

    await act(async () => harness.tour().next());
    await settle();

    expect(harness.tour().state.value).toBe("resolving");
    expect(text()).toContain("Write a note");
    expect(text()).toContain("1 of 3");
    expect(text()).not.toContain("Open a note");

    // #note-2 disappears before it is entered: the tour moves on to the last step, still showing step 1.
    await act(async () => measurer.pending.at(-1)?.answer(null));
    await settle();

    expect(harness.tour().state.index).toBe(2);
    expect(harness.tour().state.value).toBe("resolving");
    expect(text()).toContain("Write a note");
    expect(text()).not.toContain("Open a note");
    expect(text()).not.toContain("Settings live here");

    await act(async () => measurer.pending.at(-1)?.answer(READINGS["#tab-settings"] ?? null));
    await settle();

    expect(text()).toContain("Settings live here");
    expect(text()).toContain("2 of 2");
    expect(text()).not.toContain("Write a note");
  });

  it("fades out from the shown step when the last step's target is missing", async () => {
    const measurer = heldMeasurer();
    const harness = mount([NOTES_TOUR], measurer);

    await act(async () => {
      harness.tour().start("notes-intro", 1);
    });
    await settle();
    await act(async () => {
      measurer.pending[0]?.answer(READINGS["#note-2"] ?? null);
      measurer.answerProbes(READINGS);
    });
    await settle();
    await layOut(harness.container, ".pawprint-root", VIEWPORT);
    await layOut(harness.container, "#pawprint-tooltip", { width: 320, height: 121 });

    await act(async () => harness.tour().next());
    await settle();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => measurer.pending.at(-1)?.answer(null));
    await settle();

    expect(harness.statuses).toContain("completed");
    const leaving = query(harness.container, ".pawprint-root-leaving");

    expect(leaving.textContent).toContain("Open a note");
    expect(leaving.textContent).toContain("2 of 3");
    expect(leaving.textContent).not.toContain("Settings live here");
    expect(leaving.querySelector("#pawprint-next")?.textContent).toBe("Next");

    await afterExit();
  });

  it("places the next step's tooltip with its hole before the tooltip lays out again", async () => {
    const harness = mount([NOTES_TOUR], fakeMeasurer(READINGS));

    await startAndLayOut(harness);
    await act(async () => harness.tour().next());
    await settle();

    // No layout of the new tooltip yet: step 1's 320 x 121 stands in. Below #note-2's grown hole
    // (10, 152, 392 x 79), centred: (10 + 392 / 2) - 160 = 46 and 152 + 79 + 10 = 241.
    expectBox(query(harness.container, "#pawprint-tooltip"), { left: 46, top: 241, opacity: 1 });
  });

  it("fades an ended tour out without blocking taps, then removes it", async () => {
    const harness = mount([NOTES_TOUR], fakeMeasurer(READINGS));

    await startAndLayOut(harness);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await act(async () => harness.tour().dismiss());

    const root = query(harness.container, ".pawprint-root");

    expect(root.classList.contains("pawprint-root-leaving")).toBe(true);
    expect(root.getAttribute("accessibility-exclusive-focus")).not.toBe("true");

    await afterExit();

    expect(harness.container.querySelector(".pawprint-root")).toBeNull();
  });

  it("drops the overlay's motion under reducedMotion, so an ended tour goes at once", async () => {
    const harness = mount([NOTES_TOUR], fakeMeasurer(READINGS), memoryStorage(), {
      reducedMotion: true,
    });

    await startAndLayOut(harness);

    expect(
      query(harness.container, ".pawprint-root").classList.contains("pawprint-root-motion"),
    ).toBe(false);

    await act(async () => harness.tour().dismiss());

    expect(harness.container.querySelector(".pawprint-root")).toBeNull();
  });

  it("takes reduced motion from the host's globalProps when the prop is left unset", async () => {
    const host = liveHost();
    const before = host["__globalProps"];

    host["__globalProps"] = { prefersReducedMotion: true };

    try {
      const harness = mount([NOTES_TOUR], fakeMeasurer(READINGS));

      await startAndLayOut(harness);

      expect(
        query(harness.container, ".pawprint-root").classList.contains("pawprint-root-motion"),
      ).toBe(false);
    } finally {
      host["__globalProps"] = before;
    }
  });

  it("treats a measurer that rejects as a missing target and moves on", async () => {
    const known = new Map<string, Rect>(Object.entries(READINGS));

    const failing: Measurer = {
      measure: (target) =>
        target === "#new-note"
          ? Promise.reject(new Error("no such node"))
          : Promise.resolve(known.get(target) ?? null),
    };

    const harness = mount([NOTES_TOUR], failing);

    await act(async () => {
      harness.tour().start("notes-intro");
    });
    await settle();
    await settle();

    expect(harness.tour().state.value).toBe("active");
    expect(harness.tour().step?.id).toBe("note-2");
  });

  it("keeps the newest remeasure when an older answer arrives after it", async () => {
    const measurer = heldMeasurer();
    const harness = mount([NOTES_TOUR], measurer);

    await act(async () => {
      harness.tour().start("notes-intro");
    });
    await settle();
    await act(async () => {
      measurer.pending[0]?.answer(READINGS["#new-note"] ?? null);
      measurer.answerProbes(READINGS);
    });
    await settle();
    await layOut(harness.container, ".pawprint-root", VIEWPORT);

    await act(async () => harness.tour().remeasure());
    await act(async () => harness.tour().remeasure());

    const remeasures = measurer.pending.filter(
      (call) => call.target === "#new-note" && !call.scroll,
    );

    expect(remeasures).toHaveLength(2);
    await act(async () => remeasures[1]?.answer({ x: 200, y: 30, width: 69.1875, height: 34 }));
    await act(async () => remeasures[0]?.answer({ x: 100, y: 40, width: 69.1875, height: 34 }));
    await settle();

    expectBox(query(harness.container, ".pawprint-spotlight"), { left: 200, top: 30 });

    // The same root size again is not a resize and measures nothing.
    const countBefore = measurer.pending.length;

    await layOut(harness.container, ".pawprint-root", VIEWPORT);

    expect(measurer.pending).toHaveLength(countBefore);
  });

  it("start() with no steps or an index past the end returns false and leaves a running tour alone", async () => {
    const empty: TourDefinition = { id: "empty", steps: [] };
    const harness = mount([NOTES_TOUR, empty], fakeMeasurer(READINGS));

    await startAndLayOut(harness);

    const results: boolean[] = [];

    await act(async () => {
      results.push(harness.tour().start("empty"));
      results.push(harness.tour().start("notes-intro", 3));
      results.push(await harness.tour().startIfUnseen("empty"));
    });
    await settle();

    expect(results).toEqual([false, false, false]);
    expect(harness.tour().tourId).toBe("notes-intro");
    expect(harness.tour().step?.id).toBe("new-note");
    expect(harness.statuses).toEqual(["started"]);
  });

  it("hides the tooltip on a replay until it lays out again", async () => {
    const harness = mount([NOTES_TOUR], fakeMeasurer(READINGS));

    await startAndLayOut(harness);
    await act(async () => harness.tour().dismiss());
    await act(async () => {
      harness.tour().start("notes-intro");
    });
    await settle();

    expectBox(query(harness.container, "#pawprint-tooltip"), { opacity: 0 });

    await layOut(harness.container, "#pawprint-tooltip", { width: 320, height: 121 });

    expectBox(query(harness.container, "#pawprint-tooltip"), { opacity: 1 });
  });

  // Goal: progress counts only the steps a tour can show, e.g. 5 of 7 on a phone.
  it("counts only reachable steps (1 of 5 through 5 of 5) when 2 of 7 targets are missing", async () => {
    const deskTour: TourDefinition = {
      id: "desk-intro",
      steps: [
        { id: "welcome", title: "Welcome" },
        { id: "menu", target: "#desk-menu", title: "Menu" },
        { id: "tabs", target: "#desk-tabs", title: "Tabs" },
        { id: "new-booking", target: "#desk-new", title: "New booking" },
        { id: "search", target: "#desk-search", title: "Search" },
        { id: "bell", target: "#desk-bell", title: "Notifications" },
        { id: "account", target: "#desk-account", title: "Account" },
      ],
    };

    const phoneReadings = {
      "#desk-tabs": { x: 0, y: 0, width: 390, height: 40 },
      "#desk-new": { x: 280, y: 50, width: 96, height: 36 },
      "#desk-search": { x: 16, y: 50, width: 220, height: 36 },
      "#desk-bell": { x: 340, y: 12, width: 32, height: 32 },
    } satisfies Readonly<Record<string, Rect>>;

    const rendered: { index: number; total: number }[] = [];

    const harness = mount([deskTour], fakeMeasurer(phoneReadings), memoryStorage(), {
      renderTooltip: (props) => {
        rendered.push({ index: props.index, total: props.total });

        return (
          <view>
            <text className="pawprint-title">{props.step.title}</text>
            <text className="pawprint-progress">{props.tour.progressText}</text>
          </view>
        );
      },
    });

    await act(async () => {
      harness.tour().start("desk-intro");
    });
    await settle();

    expect(harness.tour().progressText).toBe("1 of 5");
    expect(announcements).toEqual([{ elementId: "pawprint-tooltip", text: "Welcome. 1 of 5" }]);

    const seen: string[] = [harness.tour().progressText];

    for (let i = 0; i < 4; i += 1) {
      await act(async () => harness.tour().next());
      await settle();
      seen.push(harness.tour().progressText);
    }

    expect(seen).toEqual(["1 of 5", "2 of 5", "3 of 5", "4 of 5", "5 of 5"]);
    expect(harness.tour().step?.id).toBe("bell");
    expect(rendered.at(-1)).toEqual({ index: 4, total: 5 });

    await act(async () => harness.tour().prev());
    await settle();
    expect(harness.tour().progressText).toBe("4 of 5");

    await act(async () => harness.tour().next());
    await settle();
    expect(harness.tour().progressText).toBe("5 of 5");

    await act(async () => harness.tour().next());
    expect(harness.statuses).toEqual(["started", "completed"]);
  });

  it("shows Done and hides Skip and Back when only one middle step is reachable", async () => {
    const harness = mount([NOTES_TOUR], fakeMeasurer({ "#note-2": READINGS["#note-2"] }));

    await act(async () => {
      harness.tour().start("notes-intro");
    });
    await settle();
    await settle();

    expect(harness.tour().step?.id).toBe("note-2");
    expect(harness.tour().progressText).toBe("1 of 1");
    expect(harness.container.querySelector("#pawprint-back")).toBeNull();
    expect(harness.container.querySelector("#pawprint-skip")).toBeNull();
    expect(query(harness.container, "#pawprint-next").textContent).toBe("Done");
  });

  it("does not probe steps with beforeShow upfront, and re-probes after beforeShow runs", async () => {
    const readings = new Map<string, Rect>([["#new-note", READINGS["#new-note"]]]);
    const measurer = fakeMeasurer(readings);

    const tourWithBeforeShow: TourDefinition = {
      id: "modal-tour",
      steps: [
        { id: "open", target: "#new-note", title: "Start" },
        {
          id: "modal",
          target: "#modal-panel",
          title: "Modal",
          beforeShow: async () => {
            readings.set("#modal-panel", { x: 40, y: 120, width: 300, height: 200 });
            readings.set("#modal-save", { x: 240, y: 280, width: 80, height: 36 });
          },
        },
        { id: "save", target: "#modal-save", title: "Save" },
      ],
    };

    const harness = mount([tourWithBeforeShow], measurer);

    await act(async () => {
      harness.tour().start("modal-tour");
    });
    await settle();

    // #modal-panel has beforeShow so it was not probed; #modal-save is not mounted yet.
    expect(measurer.calls).toEqual(["#new-note scroll", "#modal-save"]);
    expect(harness.tour().progressText).toBe("1 of 2");

    // Entering step 2 runs beforeShow, which mounts both #modal-panel and #modal-save.
    await act(async () => harness.tour().next());
    await settle();

    expect(harness.tour().step?.id).toBe("modal");
    expect(harness.tour().progressText).toBe("2 of 3");

    await act(async () => harness.tour().next());
    await settle();

    expect(harness.tour().step?.id).toBe("save");
    expect(harness.tour().progressText).toBe("3 of 3");
    expect(query(harness.container, "#pawprint-next").textContent).toBe("Done");
  });

  it("updates reachable progress when remeasure() sees a responsive target disappear or reappear", async () => {
    const readings = new Map<string, Rect>(Object.entries(READINGS));
    const harness = mount([NOTES_TOUR], fakeMeasurer(readings));

    await startAndLayOut(harness);
    expect(harness.tour().progressText).toBe("1 of 3");

    readings.delete("#tab-settings");
    await act(async () => harness.tour().remeasure());
    await settle();
    expect(harness.tour().progressText).toBe("1 of 2");

    readings.set("#tab-settings", READINGS["#tab-settings"]);
    await act(async () => harness.tour().remeasure());
    await settle();
    expect(harness.tour().progressText).toBe("1 of 3");
  });

  it("keeps full progress counts and skips probing when onTargetMissing is center or stop", async () => {
    for (const rule of ["center", "stop"] as const) {
      const measurer = fakeMeasurer({ "#new-note": READINGS["#new-note"] });
      const harness = mount([{ ...NOTES_TOUR, onTargetMissing: rule }], measurer);

      await act(async () => {
        harness.tour().start("notes-intro");
      });
      await settle();

      expect(harness.tour().progressText).toBe("1 of 3");
      expect(measurer.calls).toEqual(["#new-note scroll"]);
    }
  });
});
