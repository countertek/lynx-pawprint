import type { Rect } from "../core/index.js";
import type { Measurer } from "./types";

interface BoundingClientRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Measures targets with `lynx.createSelectorQuery()` on the background thread. Both calls go
 * in one query so the rect is read after the scroll has been applied.
 */
export const selectorQueryMeasurer: Measurer = {
  measure(target, { scroll }) {
    return new Promise<Rect | null>((done) => {
      const query = lynx.createSelectorQuery();

      if (scroll) {
        query.select(target).invoke({
          method: "scrollIntoView",
          params: {
            scrollIntoViewOptions: { block: "center", inline: "center", behavior: "none" },
          },
        });
      }

      query
        .select(target)
        .invoke({
          method: "boundingClientRect",
          success: (rect: BoundingClientRect) =>
            done({ x: rect.left, y: rect.top, width: rect.width, height: rect.height }),
          fail: () => done(null),
        })
        .exec();
    });
  },
};
