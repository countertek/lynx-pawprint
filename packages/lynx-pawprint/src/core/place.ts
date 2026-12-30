export type Side = "top" | "bottom" | "left" | "right";

export type Align = "start" | "center" | "end";

/** Where a step's tooltip goes: a side with an optional alignment, the side with most room, or a centred dialog. */
export type Placement = Side | `${Side}-start` | `${Side}-end` | "auto" | "center";

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface PlaceOptions {
  readonly side?: Side | "auto" | "center";
  readonly align?: Align;
  /** Distance between the target and the tooltip, room for the arrow included. */
  readonly gap?: number;
  /** Space the tooltip keeps from every viewport edge. */
  readonly margin?: number;
  /** Least distance from the arrow's centre to a tooltip corner, so the arrow stays on the straight edge past the corner radius. */
  readonly arrowPadding?: number;
}

export interface TooltipPlacement {
  readonly x: number;
  readonly y: number;
  readonly side: Side | "center";
  /** Arrow centre along the edge facing the target: from the left for top and bottom, from the top for left and right. Null when centred. */
  readonly arrow: number | null;
}

const OPPOSITE: Readonly<Record<Side, Side>> = {
  top: "bottom",
  bottom: "top",
  left: "right",
  right: "left",
};

const SIDES: readonly Side[] = ["bottom", "top", "right", "left"];

const PLACEMENT_SIDES: readonly (Side | "auto" | "center")[] = [...SIDES, "auto", "center"];

export interface ParsedPlacement {
  readonly side: Side | "auto" | "center";
  readonly align: Align;
}

export function parsePlacement(placement: Placement): ParsedPlacement {
  const [head, tail] = placement.split("-");
  const side = PLACEMENT_SIDES.find((candidate) => candidate === head) ?? "auto";

  return { side, align: tail === "start" || tail === "end" ? tail : "center" };
}

function isVertical(side: Side): boolean {
  return side === "top" || side === "bottom";
}

function room(side: Side, target: Rect, viewport: Size): number {
  switch (side) {
    case "top":
      return target.y;
    case "bottom":
      return viewport.height - (target.y + target.height);
    case "left":
      return target.x;
    case "right":
      return viewport.width - (target.x + target.width);
  }
}

/** Where the tooltip's edge nearest the viewport origin falls along the side's main axis. */
function mainStart(side: Side, target: Rect, tooltip: Size, gap: number): number {
  switch (side) {
    case "top":
      return target.y - gap - tooltip.height;
    case "bottom":
      return target.y + target.height + gap;
    case "left":
      return target.x - gap - tooltip.width;
    case "right":
      return target.x + target.width + gap;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function candidates(side: Side | "auto", target: Rect, viewport: Size): readonly Side[] {
  const byRoom = (sides: readonly Side[]): Side[] =>
    [...sides].sort((a, b) => room(b, target, viewport) - room(a, target, viewport));

  if (side === "auto") return byRoom(SIDES);

  const opposite = OPPOSITE[side];

  return [side, opposite, ...byRoom(SIDES.filter((s) => s !== side && s !== opposite))];
}

function centred(tooltip: Size, viewport: Size): TooltipPlacement {
  return {
    x: (viewport.width - tooltip.width) / 2,
    y: (viewport.height - tooltip.height) / 2,
    side: "center",
    arrow: null,
  };
}

/**
 * Places a tooltip next to a target, all in viewport coordinates. It tries the preferred
 * side, then the opposite side, then the remaining sides by most room; the first side where
 * the tooltip, a gap away from the target, lies wholly inside the viewport margin wins. The tooltip then shifts along that
 * side to stay inside the margin. When no side has room it is centred in the viewport.
 */
export function place(
  target: Rect,
  tooltip: Size,
  viewport: Size,
  options: PlaceOptions = {},
): TooltipPlacement {
  const {
    side: preferred = "bottom",
    align = "center",
    gap = 10,
    margin = 8,
    arrowPadding = 12,
  } = options;

  if (preferred === "center") return centred(tooltip, viewport);

  const side = candidates(preferred, target, viewport).find((candidate) => {
    const vertical = isVertical(candidate);
    const main = vertical ? tooltip.height : tooltip.width;
    const cross = vertical ? tooltip.width : tooltip.height;
    const mainSpan = vertical ? viewport.height : viewport.width;
    const crossSpan = vertical ? viewport.width : viewport.height;
    const start = mainStart(candidate, target, tooltip, gap);

    return start >= margin && start + main <= mainSpan - margin && cross + 2 * margin <= crossSpan;
  });

  if (side === undefined) return centred(tooltip, viewport);

  const vertical = isVertical(side);
  const targetStart = vertical ? target.x : target.y;
  const targetSize = vertical ? target.width : target.height;
  const size = vertical ? tooltip.width : tooltip.height;
  const span = vertical ? viewport.width : viewport.height;

  const aligned =
    align === "start"
      ? targetStart
      : align === "end"
        ? targetStart + targetSize - size
        : targetStart + targetSize / 2 - size / 2;

  const cross = clamp(aligned, margin, span - margin - size);

  const arrow =
    size < 2 * arrowPadding
      ? size / 2
      : clamp(targetStart + targetSize / 2 - cross, arrowPadding, size - arrowPadding);

  const start = mainStart(side, target, tooltip, gap);

  return vertical ? { x: cross, y: start, side, arrow } : { x: start, y: cross, side, arrow };
}
