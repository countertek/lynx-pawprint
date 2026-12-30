import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

// The notes example's 3-step tour, as the approved design names it: each step's spotlight must
// sit on its target, the second step's target must take taps, and the third step's tooltip
// must flip above the bottom tab.

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

async function box(locator: Locator): Promise<Box> {
  return locator.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();

    return { x, y, width, height };
  });
}

/** The spotlight's drawn box minus its padding: the rect the tour measured for the target. */
async function spotlightHole(page: Page): Promise<Box> {
  const spotlight = page.locator(".pawprint-spotlight");

  return spotlight.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const padding = Number.parseFloat(getComputedStyle(element).paddingLeft);

    return {
      x: x + padding,
      y: y + padding,
      width: width - 2 * padding,
      height: height - 2 * padding,
    };
  });
}

/** Largest gap, in CSS px, between the spotlight's hole and the target's box on any edge. */
async function spotlightGap(page: Page, target: string): Promise<number> {
  const want = await box(page.locator(target));
  const got = await spotlightHole(page);

  return Math.max(
    Math.abs(got.x - want.x),
    Math.abs(got.y - want.y),
    Math.abs(got.width - want.width),
    Math.abs(got.height - want.height),
  );
}

async function expectSpotlightOn(page: Page, target: string, title: string): Promise<void> {
  await expect(page.locator(".pawprint-title")).toHaveText(title);
  await expect(page.locator("#pawprint-tooltip")).toHaveCSS("opacity", "1");
  expect((await box(page.locator(target))).width).toBeGreaterThan(0);
  await expect.poll(() => spotlightGap(page, target)).toBeLessThan(0.5);
}

declare global {
  interface Window {
    pawprintSamples?: Sample[];
    pawprintStopRecording?: boolean;
  }
}

interface Sample {
  /** The dim frame's top border, or null on a frame with no dim frame. */
  readonly dim: number | null;
  readonly tooltipOpacity: number | null;
  readonly spotlightLeft: number | null;
  readonly title: string | null;
}

/** Starts recording the overlay on every animation frame; the returned function stops and reads it. */
async function recordFrames(page: Page): Promise<() => Promise<Sample[]>> {
  await page.evaluate(() => {
    const deep = (root: ParentNode, selector: string): Element | null => {
      const hit = root.querySelector(selector);

      if (hit !== null) return hit;

      for (const element of root.querySelectorAll("*")) {
        const found = element.shadowRoot === null ? null : deep(element.shadowRoot, selector);

        if (found !== null) return found;
      }

      return null;
    };

    const read = (selector: string, property: string): number | null => {
      const element = deep(document, selector);

      return element === null
        ? null
        : Number.parseFloat(getComputedStyle(element).getPropertyValue(property));
    };

    const samples: Sample[] = [];

    const tick = (): void => {
      samples.push({
        dim: read(".pawprint-frame", "border-top-width"),
        tooltipOpacity: read("#pawprint-tooltip", "opacity"),
        spotlightLeft: read(".pawprint-spotlight", "left"),
        title: deep(document, ".pawprint-title")?.textContent ?? null,
      });

      if (window.pawprintStopRecording !== true) requestAnimationFrame(tick);
    };

    window.pawprintSamples = samples;
    window.pawprintStopRecording = false;
    requestAnimationFrame(tick);
  });

  return () =>
    page.evaluate(() => {
      window.pawprintStopRecording = true;

      return window.pawprintSamples ?? [];
    });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("each step's spotlight matches its target, and Done ends the tour", async ({ page }, info) => {
  const tooltip = page.locator("#pawprint-tooltip");

  await expect(page.locator(".pawprint-progress")).toHaveText("1 of 3");
  await expectSpotlightOn(page, "#new-note", "Write a note");
  await expect(tooltip).toHaveAttribute("data-side", "bottom");
  await page.screenshot({ path: info.outputPath("step-1.png") });

  await page.locator("#pawprint-next").click();
  await expect(page.locator(".pawprint-progress")).toHaveText("2 of 3");
  await expectSpotlightOn(page, "#note-2", "Open a note");
  await page.screenshot({ path: info.outputPath("step-2.png") });

  // An interactive step leaves the hole open: a tap on the note reaches the app.
  await page.locator("#note-2").click();
  await expect(page.locator("#note-2")).toHaveClass(/note-opened/);

  await page.locator("#pawprint-next").click();
  await expect(page.locator(".pawprint-progress")).toHaveText("3 of 3");
  await expectSpotlightOn(page, "#tab-settings", "Settings live here");
  await expect(tooltip).toHaveAttribute("data-side", "top");
  await expect(page.locator("#pawprint-next")).toHaveText("Done");
  await page.screenshot({ path: info.outputPath("step-3.png") });

  await page.locator("#pawprint-next").click();
  await expect(page.locator(".pawprint-root")).toHaveCount(0);
});

test("a step that is not interactive keeps taps away from its target", async ({ page }) => {
  const notes = page.locator(".note");

  await expectSpotlightOn(page, "#new-note", "Write a note");
  await expect(notes).toHaveCount(8);

  // The hole cover sits over the target, so the click lands on the overlay, not on + New.
  await page.locator("#new-note").click({ force: true });
  await expect(notes).toHaveCount(8);
  await expect(page.locator(".pawprint-title")).toHaveText("Write a note");

  // Once the tour is gone the same click adds a note, so the check above can fail.
  await page.keyboard.press("Escape");
  await page.locator("#new-note").click();
  await expect(notes).toHaveCount(9);
});

test("arrow keys move between steps and Escape dismisses the tour", async ({ page }) => {
  await expectSpotlightOn(page, "#new-note", "Write a note");

  await page.keyboard.press("ArrowRight");
  await expectSpotlightOn(page, "#note-2", "Open a note");

  await page.keyboard.press("ArrowLeft");
  await expectSpotlightOn(page, "#new-note", "Write a note");

  await page.keyboard.press("Escape");
  await expect(page.locator(".pawprint-root")).toHaveCount(0);
});

test("Skip ends the tour and ? replays it", async ({ page }) => {
  await expect(page.locator(".pawprint-title")).toHaveText("Write a note");
  await page.locator("#pawprint-skip").click();
  await expect(page.locator(".pawprint-root")).toHaveCount(0);

  await page.locator("#replay-tour").click();
  await expectSpotlightOn(page, "#new-note", "Write a note");
});

// The flash between steps: the tooltip blanked for a frame or more while the next step was
// measured. Every frame of a step change must keep the dim and a fully opaque tooltip, and the
// hole glides to the next target instead of jumping.
test("a step change keeps the dim and the tooltip on every frame, and the hole glides", async ({
  page,
}) => {
  await expectSpotlightOn(page, "#new-note", "Write a note");

  const from = (await box(page.locator("#new-note"))).x;
  const stop = await recordFrames(page);

  await page.locator("#pawprint-next").click();
  await expectSpotlightOn(page, "#note-2", "Open a note");

  const to = (await box(page.locator("#note-2"))).x;
  const samples = await stop();

  expect(samples.filter((sample) => sample.dim === null || sample.dim <= 0)).toEqual([]);
  expect(samples.filter((sample) => sample.tooltipOpacity !== 1)).toEqual([]);
  expect(
    samples.some(
      (sample) =>
        sample.spotlightLeft !== null &&
        sample.spotlightLeft < from - 1 &&
        sample.spotlightLeft > to + 1,
    ),
  ).toBe(true);
});

test("a missing last step ends the tour without ever drawing its tooltip", async ({ page }) => {
  await expectSpotlightOn(page, "#new-note", "Write a note");
  await page.locator("#pawprint-next").click();
  await expectSpotlightOn(page, "#note-2", "Open a note");

  // Renaming the element takes it away from the tour's selector query, as a target that a
  // narrow layout leaves out would be.
  await page
    .locator("#tab-settings")
    .evaluate((element) => element.setAttribute("id", "tab-settings-gone"));

  const stop = await recordFrames(page);

  await page.locator("#pawprint-next").click();
  await expect(page.locator("#pawprint-tooltip")).toHaveCount(0);

  const titles = (await stop()).map((sample) => sample.title);

  expect(titles).toContain("Open a note");
  expect(titles.filter((title) => title === "Settings live here")).toEqual([]);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the hole moves in one cut and an ended tour goes at once", async ({ page }) => {
    await expectSpotlightOn(page, "#new-note", "Write a note");
    await expect(page.locator(".pawprint-root")).not.toHaveClass(/pawprint-root-motion/);

    const from = (await box(page.locator("#new-note"))).x;
    const stop = await recordFrames(page);

    await page.locator("#pawprint-next").click();
    await expectSpotlightOn(page, "#note-2", "Open a note");

    const to = (await box(page.locator("#note-2"))).x;
    const samples = await stop();

    expect(samples.some((sample) => sample.spotlightLeft === to)).toBe(true);
    expect(
      samples.filter(
        (sample) =>
          sample.spotlightLeft !== null &&
          sample.spotlightLeft < from - 1 &&
          sample.spotlightLeft > to + 1,
      ),
    ).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(page.locator(".pawprint-root")).toHaveCount(0, { timeout: 100 });
  });
});

test("the spotlight follows its target when the window is resized", async ({ page }) => {
  await expectSpotlightOn(page, "#new-note", "Write a note");
  await page.keyboard.press("ArrowRight");
  await expectSpotlightOn(page, "#note-2", "Open a note");
  await page.keyboard.press("ArrowRight");
  await expectSpotlightOn(page, "#tab-settings", "Settings live here");

  const before = await box(page.locator("#tab-settings"));

  await page.setViewportSize({ width: 900, height: 600 });
  await expect.poll(async () => (await box(page.locator("#tab-settings"))).x).not.toBe(before.x);
  await expectSpotlightOn(page, "#tab-settings", "Settings live here");
});

test("progress counts only reachable steps when leading or trailing targets are missing", async ({
  page,
}) => {
  await expectSpotlightOn(page, "#new-note", "Write a note");
  await page.keyboard.press("Escape");
  await expect(page.locator(".pawprint-root")).toHaveCount(0);

  await page
    .locator("#new-note")
    .evaluate((element) => element.setAttribute("id", "new-note-gone"));
  await page.locator("#replay-tour").click();
  await expectSpotlightOn(page, "#note-2", "Open a note");
  await expect(page.locator(".pawprint-progress")).toHaveText("1 of 2");
  await expect(page.locator("#pawprint-back")).toHaveCount(0);

  await page.locator("#pawprint-next").click();
  await expectSpotlightOn(page, "#tab-settings", "Settings live here");
  await expect(page.locator(".pawprint-progress")).toHaveText("2 of 2");
  await expect(page.locator("#pawprint-next")).toHaveText("Done");
  await page.locator("#pawprint-next").click();
  await expect(page.locator(".pawprint-root")).toHaveCount(0);

  await page
    .locator("#new-note-gone")
    .evaluate((element) => element.setAttribute("id", "new-note"));
  await page
    .locator("#tab-settings")
    .evaluate((element) => element.setAttribute("id", "tab-settings-gone"));
  await page.locator("#replay-tour").click();
  await expectSpotlightOn(page, "#new-note", "Write a note");
  await expect(page.locator(".pawprint-progress")).toHaveText("1 of 2");

  await page.locator("#pawprint-next").click();
  await expectSpotlightOn(page, "#note-2", "Open a note");
  await expect(page.locator(".pawprint-progress")).toHaveText("2 of 2");
  await expect(page.locator("#pawprint-skip")).toHaveCount(0);
  await expect(page.locator("#pawprint-next")).toHaveText("Done");

  await page.locator("#pawprint-next").click();
  await expect(page.locator(".pawprint-root")).toHaveCount(0);
});
