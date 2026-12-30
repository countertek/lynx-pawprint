import { useContext, useEffect, useRef, useState } from "@lynx-js/react";
import type { ReactNode } from "@lynx-js/react";

import { parsePlacement, place, tourProgress } from "../core/index.js";
import type { Rect, Size, TooltipPlacement } from "../core/index.js";
import { focusAndAnnounce } from "./accessibility";
import { OverlayContext } from "./context";
import { keyAction } from "./keys";
import type { TooltipRenderProps } from "./types";

import "./overlay.css";

/** Matches the stylesheet's `--pawprint-spot-padding` fallback; the drawn spotlight corrects it once it lays out. */
const DEFAULT_SPOT_PADDING = 6;

/** Space between the spotlight's edge and the tooltip; the rotated 12 px arrow reaches 8.5 px into it. */
const TOOLTIP_GAP = 10;

const TOOLTIP_MARGIN = 8;

const TOOLTIP_MAX_WIDTH = 320;

const ARROW_HALF = 6;

const TITLE_ID = "pawprint-title";

/**
 * How long an ended tour stays mounted while it fades out. The stylesheet's leave transition
 * must end inside it, or the last frames of the fade are cut off.
 */
export const EXIT_MS = 200;

const TOOLTIP_ID = "pawprint-tooltip";

/** Read by the web platform's screen readers; native platforms ignore unknown attributes. */
const WEB_DIALOG = {
  role: "dialog",
  "aria-modal": "true",
  "aria-labelledby": TITLE_ID,
} as const;

function isTextContent(value: ReactNode): value is string {
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- ReactNode union distinguishes plain text from JSX elements
  return typeof value === "string";
}

interface LayoutEvent {
  readonly detail: {
    readonly width: number;
    readonly height: number;
    readonly left: number;
    readonly top: number;
  };
}

interface KeyEvent {
  readonly key: string;
  readonly keyCode?: number;
}

function grow(rect: Rect, by: number): Rect {
  return {
    x: rect.x - by,
    y: rect.y - by,
    width: rect.width + 2 * by,
    height: rect.height + 2 * by,
  };
}

function arrowStyle(placement: TooltipPlacement): Record<string, string> | null {
  if (placement.arrow === null || placement.side === "center") return null;

  const along = `${placement.arrow - ARROW_HALF}px`;
  const edge = `${-ARROW_HALF}px`;

  switch (placement.side) {
    case "bottom":
      return { top: edge, left: along };
    case "top":
      return { bottom: edge, left: along };
    case "right":
      return { left: edge, top: along };
    case "left":
      return { right: edge, top: along };
  }
}

function TourButton(props: {
  readonly id: string;
  readonly label: string;
  readonly variant: "primary" | "secondary" | "plain";
  readonly onTap: () => void;
}): ReactNode {
  return (
    <view
      id={props.id}
      className={`pawprint-button pawprint-button-${props.variant}`}
      bindtap={props.onTap}
      accessibility-element={true}
      accessibility-label={props.label}
      accessibility-traits="button"
    >
      <text className="pawprint-button-label">{props.label}</text>
    </view>
  );
}

function DefaultTooltip({
  tour,
  step,
  index,
  total,
  labels,
  titleId,
}: TooltipRenderProps): ReactNode {
  const last = index === total - 1;

  return (
    <view className="pawprint-content">
      <view className="pawprint-header">
        {step.title === undefined ? null : isTextContent(step.title) ? (
          <text id={titleId} className="pawprint-title">
            {step.title}
          </text>
        ) : (
          <view id={titleId} className="pawprint-title">
            {step.title}
          </view>
        )}
        <view
          id="pawprint-close"
          className="pawprint-button pawprint-close"
          bindtap={tour.dismiss}
          accessibility-element={true}
          accessibility-label={labels.close}
          accessibility-traits="button"
        >
          <text className="pawprint-close-label">×</text>
        </view>
      </view>
      {step.body === undefined ? null : isTextContent(step.body) ? (
        <text className="pawprint-body">{step.body}</text>
      ) : (
        <view className="pawprint-body">{step.body}</view>
      )}
      <view className="pawprint-footer">
        <text className="pawprint-progress">{tour.progressText}</text>
        <view className="pawprint-actions">
          {last ? null : (
            <TourButton id="pawprint-skip" label={labels.skip} variant="plain" onTap={tour.skip} />
          )}
          {index === 0 ? null : (
            <TourButton
              id="pawprint-back"
              label={labels.back}
              variant="secondary"
              onTap={tour.prev}
            />
          )}
          <TourButton
            id="pawprint-next"
            label={last ? labels.done : labels.next}
            variant="primary"
            onTap={tour.next}
          />
        </view>
      </view>
    </view>
  );
}

function swallow(): void {}

/**
 * The overlay's root, for a running tour and for an ended one fading out. Both go through this
 * one JSX tree: ReactLynx builds a separate element for each JSX literal, and a new root would
 * restart the enter animation instead of fading the shown one out.
 */
function overlayRoot(props: {
  readonly className: string;
  readonly zIndex: number;
  readonly parts: ReactNode;
  readonly live?: {
    readonly onLayout: (event: LayoutEvent) => void;
    readonly onPadding: (event: LayoutEvent) => void;
    readonly onKey: ((event: KeyEvent) => void) | undefined;
  };
}): ReactNode {
  const { live } = props;

  return (
    <view
      className={props.className}
      style={{ zIndex: String(props.zIndex) }}
      accessibility-exclusive-focus={live !== undefined}
      bindlayoutchange={live?.onLayout}
      global-bindkeydown={live?.onKey}
    >
      <view className="pawprint-padding-probe" bindlayoutchange={live?.onPadding} />
      {props.parts}
    </view>
  );
}

function stepAnnouncement(tour: TooltipRenderProps["tour"] | undefined): string {
  if (tour === undefined) return "";

  const title = tour.step?.title;

  return isTextContent(title) ? `${title}. ${tour.progressText}` : tour.progressText;
}

/**
 * Draws the running tour: a dim layer with a hole over the target, four views that catch taps
 * outside the hole, and the tooltip with its arrow. TourProvider renders it.
 */
export function TourOverlay(): ReactNode {
  const model = useContext(OverlayContext);

  const [tooltip, setTooltip] = useState<{
    readonly key: string;
    readonly run: number;
    readonly size: Size;
  } | null>(null);

  const [padding, setPadding] = useState(DEFAULT_SPOT_PADDING);

  // The tooltip's last placement in this run, so it stays where it was while the next step
  // resolves instead of blanking, and glides from there once the new step is placed.
  const lastPlacement = useRef<{
    readonly run: number;
    readonly placement: TooltipPlacement;
  } | null>(null);

  // The last shown step's tooltip content in this run. A resolving step may turn out missing
  // and be skipped, so its title, body and progress never draw until its target resolves.
  const lastContent = useRef<{
    readonly run: number;
    readonly props: TooltipRenderProps;
  } | null>(null);

  // The last running overlay's parts, drawn once more while an ended tour fades out.
  const lastParts = useRef<ReactNode>(null);
  const [, setFaded] = useState(0);

  const tour = model?.tour;
  const state = tour?.state;
  const run = model?.run ?? 0;
  const placementKey = state === undefined ? "" : `${run}:${tour?.tourId}:${state.index}`;
  const active = state?.value === "active";
  const ended = state === undefined || state.value === "inactive";
  const still = model?.reducedMotion ?? true;
  const leaving = ended && lastParts.current !== null && !still;

  const announcement = useRef("");
  announcement.current = stepAnnouncement(tour);

  useEffect(() => {
    if (!active || placementKey === "") return;

    focusAndAnnounce(TOOLTIP_ID, announcement.current);
  }, [active, placementKey]);

  useEffect(() => {
    if (!leaving) return;

    const timer = setTimeout(() => {
      lastParts.current = null;
      setFaded((n) => n + 1);
    }, EXIT_MS);

    return () => clearTimeout(timer);
  }, [leaving]);

  if (model === null || tour === undefined || state === undefined || state.value === "inactive") {
    if (!leaving) {
      lastParts.current = null;

      return null;
    }

    // Nothing in the fading copy takes taps, keys or accessibility focus: the app is live again.
    return overlayRoot({
      className: "pawprint-root pawprint-root-motion pawprint-root-leaving",
      zIndex: model?.zIndex ?? 0,
      parts: lastParts.current,
    });
  }

  const { viewport, labels, keyboard, zIndex, renderTooltip } = model;
  const step = tour.step;

  const onKey = (event: KeyEvent): void => {
    switch (keyAction(event.key, event.keyCode)) {
      case "next":
        tour.next();
        break;
      case "prev":
        tour.prev();
        break;
      case "dismiss":
        tour.dismiss();
        break;
      case null:
        break;
    }
  };

  const onRootLayout = (event: LayoutEvent): void => {
    const { left, top, width, height } = event.detail;

    model.setViewport({ x: left, y: top, width, height });
  };

  const spot =
    model.spot === null || viewport === null
      ? null
      : { ...model.spot, x: model.spot.x - viewport.x, y: model.spot.y - viewport.y };

  // The probe is an empty box with the spot padding on each side, so its width is twice the
  // padding. The spotlight itself cannot say: its size glides between steps.
  const onPaddingLayout = (event: LayoutEvent): void => {
    setPadding(event.detail.width / 2);
  };

  const tooltipWidth =
    viewport === null
      ? TOOLTIP_MAX_WIDTH
      : Math.min(TOOLTIP_MAX_WIDTH, viewport.width - 2 * TOOLTIP_MARGIN);

  // Until this step's tooltip lays out, the last step's size in this run stands in for it, so
  // the tooltip is placed in the same frame as the hole rather than vanishing for one.
  const tooltipSize = tooltip !== null && tooltip.run === run ? tooltip.size : null;

  const fresh =
    !active || viewport === null || tooltipSize === null || step === null
      ? null
      : model.spot === null
        ? place({ x: 0, y: 0, width: 0, height: 0 }, tooltipSize, viewport, { side: "center" })
        : spot === null
          ? null
          : place(grow(spot, padding), tooltipSize, viewport, {
              ...parsePlacement(step.placement ?? "bottom"),
              gap: TOOLTIP_GAP,
              margin: TOOLTIP_MARGIN,
            });

  const previous = lastPlacement.current?.run === run ? lastPlacement.current.placement : null;
  const placement = fresh ?? previous;

  if (fresh !== null) lastPlacement.current = { run, placement: fresh };

  const arrow = placement === null ? null : arrowStyle(placement);

  const onTooltipLayout = (event: LayoutEvent): void => {
    const { width, height } = event.detail;

    setTooltip((current) =>
      current !== null &&
      current.key === placementKey &&
      current.size.width === width &&
      current.size.height === height
        ? current
        : { key: placementKey, run, size: { width, height } },
    );
  };

  const hole = spot === null ? null : grow(spot, padding);

  // Border widths of the dim frame, from each viewport edge to the grown hole; zero where the
  // hole runs past the edge.
  const frame =
    hole === null || viewport === null
      ? null
      : {
          top: Math.max(0, hole.y),
          left: Math.max(0, hole.x),
          bottom: Math.max(0, viewport.height - hole.y - hole.height),
          right: Math.max(0, viewport.width - hole.x - hole.width),
        };

  const held = !active && lastContent.current?.run === run ? lastContent.current.props : null;
  const progress = tourProgress(state);

  const contentProps: TooltipRenderProps | null =
    held ??
    (step === null
      ? null
      : {
          tour,
          step,
          index: progress.index,
          total: progress.total,
          labels,
          titleId: TITLE_ID,
        });

  if (active && contentProps !== null) lastContent.current = { run, props: contentProps };

  const content = contentProps === null ? null : (renderTooltip ?? DefaultTooltip)(contentProps);

  const parts = (
    <>
      {spot === null ? (
        <view
          className={
            active && model.spot === null
              ? "pawprint-backdrop"
              : "pawprint-backdrop pawprint-backdrop-clear"
          }
          catchtap={swallow}
        />
      ) : (
        <>
          {frame === null ? null : (
            <view
              className="pawprint-frame"
              style={{
                borderTopWidth: `${frame.top}px`,
                borderLeftWidth: `${frame.left}px`,
                borderBottomWidth: `${frame.bottom}px`,
                borderRightWidth: `${frame.right}px`,
              }}
            />
          )}
          <view
            className="pawprint-spotlight"
            style={{
              left: `${spot.x}px`,
              top: `${spot.y}px`,
              width: `${spot.width}px`,
              height: `${spot.height}px`,
            }}
          >
            <view className="pawprint-spotlight-shape" />
          </view>
          <view
            className="pawprint-blocker pawprint-blocker-top"
            style={{ top: "0px", left: "0px", right: "0px", height: `${spot.y}px` }}
            catchtap={swallow}
          />
          <view
            className="pawprint-blocker pawprint-blocker-bottom"
            style={{ top: `${spot.y + spot.height}px`, bottom: "0px", left: "0px", right: "0px" }}
            catchtap={swallow}
          />
          <view
            className="pawprint-blocker pawprint-blocker-left"
            style={{
              top: `${spot.y}px`,
              height: `${spot.height}px`,
              left: "0px",
              width: `${spot.x}px`,
            }}
            catchtap={swallow}
          />
          <view
            className="pawprint-blocker pawprint-blocker-right"
            style={{
              top: `${spot.y}px`,
              height: `${spot.height}px`,
              left: `${spot.x + spot.width}px`,
              right: "0px",
            }}
            catchtap={swallow}
          />
          {model.spotCurrent && step?.interactive === true ? null : (
            <view
              className="pawprint-blocker pawprint-hole-cover"
              style={{
                left: `${spot.x}px`,
                top: `${spot.y}px`,
                width: `${spot.width}px`,
                height: `${spot.height}px`,
              }}
              catchtap={swallow}
            />
          )}
        </>
      )}
      {contentProps === null ? null : (
        <view
          id={TOOLTIP_ID}
          className={
            previous === null ? "pawprint-tooltip" : "pawprint-tooltip pawprint-tooltip-placed"
          }
          style={{
            width: `${tooltipWidth}px`,
            left: `${placement?.x ?? 0}px`,
            top: `${placement?.y ?? 0}px`,
            opacity: placement === null ? "0" : "1",
          }}
          bindlayoutchange={onTooltipLayout}
          catchtap={swallow}
          data-side={placement?.side ?? ""}
          {...WEB_DIALOG}
        >
          {arrow === null ? null : <view className="pawprint-arrow" style={arrow} />}
          {content}
        </view>
      )}
    </>
  );

  lastParts.current = parts;

  return overlayRoot({
    className: still ? "pawprint-root" : "pawprint-root pawprint-root-motion",
    zIndex,
    parts,
    live: {
      onLayout: onRootLayout,
      onPadding: onPaddingLayout,
      onKey: keyboard ? onKey : undefined,
    },
  });
}
