import {
  useCallback,
  useEffect,
  useLynxGlobalEventListener,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "@lynx-js/react";
import type { ReactNode } from "@lynx-js/react";

import { initialTourState, settleBeforeShow, tourReducer } from "../core/index";
import type { Rect, Size, TourEvent, TourState } from "../core/index";
import { OverlayContext, TourContext } from "./context";
import type { OverlayModel } from "./context";
import { DEFAULT_LABELS } from "./labels";
import { selectorQueryMeasurer } from "./measurer";
import { memoryStorage, seenKey } from "./storage";
import { TourOverlay } from "./TourOverlay";
import type {
  Measurer,
  StatusListener,
  StepListener,
  TooltipRenderProps,
  TourApi,
  TourDefinition,
  TourLabels,
  TourStorage,
} from "./types";

export interface TourProviderProps {
  readonly tours: readonly TourDefinition[];
  readonly children?: ReactNode;
  /** Where "tour seen" records go; memory by default, so they last until the app restarts. */
  readonly storage?: TourStorage;
  /** Esc dismisses, ArrowRight and Enter go next, ArrowLeft goes back. Pass false to handle keys yourself. */
  readonly keyboard?: boolean;
  /** z-index of the overlay root; 1000 by default. */
  readonly zIndex?: number;
  readonly labels?: Partial<TourLabels>;
  /** Replaces the default tooltip content; the overlay still positions it and draws the arrow. */
  readonly renderTooltip?: (props: TooltipRenderProps) => ReactNode;
  /** Replaces the selector-query measurer, for tests or a custom host. */
  readonly measurer?: Measurer;
  readonly onStepChange?: StepListener;
  readonly onStatusChange?: StatusListener;
}

type ProviderEvent =
  | TourEvent<ReactNode>
  | { readonly type: "LOAD"; readonly state: TourState<ReactNode> };

function providerReducer(state: TourState<ReactNode>, event: ProviderEvent): TourState<ReactNode> {
  return event.type === "LOAD" ? event.state : tourReducer(state, event);
}

const IDLE: TourState<ReactNode> = initialTourState<ReactNode>([]);

type Viewport = Size & { readonly x: number; readonly y: number };

export function TourProvider(props: TourProviderProps): ReactNode {
  const {
    children,
    keyboard = true,
    zIndex = 1000,
    measurer = selectorQueryMeasurer,
    renderTooltip,
  } = props;

  const [fallbackStorage] = useState(memoryStorage);
  const storage = props.storage ?? fallbackStorage;
  const labels = useMemo<TourLabels>(
    () => ({ ...DEFAULT_LABELS, ...props.labels }),
    [props.labels],
  );

  const [state, dispatch] = useReducer(providerReducer, IDLE);
  const [tourId, setTourId] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const [spot, setSpot] = useState<{ readonly index: number; readonly rect: Rect } | null>(null);
  const [viewport, setViewport] = useState<Viewport | null>(null);

  const latest = useRef({ state, tourId, props, measurer });
  latest.current = { state, tourId, props, measurer };

  const start = useCallback((id: string, index = 0) => {
    const tour = latest.current.props.tours.find((candidate) => candidate.id === id);

    if (tour === undefined) return;

    setTourId(id);
    setRun((n) => n + 1);
    setSpot(null);
    dispatch({ type: "LOAD", state: initialTourState(tour.steps, tour.onTargetMissing) });
    dispatch({ type: "START", index });
  }, []);

  const startIfUnseen = useCallback(
    async (id: string) => {
      const tour = latest.current.props.tours.find((candidate) => candidate.id === id);

      if (tour === undefined) return false;

      if ((await storage.get(seenKey(tour))) !== null) return false;

      start(id);

      return true;
    },
    [start, storage],
  );

  const remeasure = useCallback(() => {
    const { state: current } = latest.current;
    const target = current.steps[current.index]?.target;

    if (current.value !== "active" || target === undefined) return;

    const index = current.index;

    void latest.current.measurer.measure(target, { scroll: false }).then((rect) => {
      const now = latest.current.state;

      if (rect !== null && now.value === "active" && now.index === index) setSpot({ index, rect });
    });
  }, []);

  const handleBack = useCallback(() => {
    if (latest.current.state.value === "inactive") return false;

    dispatch({ type: "DISMISS" });

    return true;
  }, []);

  useLynxGlobalEventListener("onWindowResize", remeasure);

  // The overlay root fills the window, so its size changing is a window resize too. Lynx for
  // web sends no onWindowResize, and this covers it there.
  const onViewport = useCallback(
    (next: Viewport) => {
      setViewport((current) => {
        if (current !== null && (current.width !== next.width || current.height !== next.height))
          remeasure();

        return next;
      });
    },
    [remeasure],
  );

  // Find and measure each step's target as the tour enters it. The step's index is checked
  // again when the answer arrives, so a slow answer for a step already left is dropped.
  useEffect(() => {
    if (state.value !== "resolving") return;

    const index = state.index;
    const step = state.steps[index];
    let live = true;

    if (step === undefined) return;

    void (async () => {
      await settleBeforeShow(step);

      if (!live) return;

      if (step.target === undefined) {
        dispatch({ type: "TARGET.RESOLVED", index });

        return;
      }

      const rect = await measurer.measure(step.target, { scroll: true });

      if (!live) return;

      if (rect === null) {
        dispatch({ type: "TARGET.NOT_FOUND", index });

        return;
      }

      setSpot({ index, rect });
      dispatch({ type: "TARGET.RESOLVED", index });
    })();

    return () => {
      live = false;
    };
  }, [state.value, state.index, state.steps, measurer, run]);

  useEffect(() => {
    if (state.status === null || tourId === null) return;

    latest.current.props.onStatusChange?.(state.status, tourId);

    if (
      state.status === "completed" ||
      state.status === "skipped" ||
      state.status === "dismissed"
    ) {
      const tour = latest.current.props.tours.find((candidate) => candidate.id === tourId);

      if (tour !== undefined) void storage.set(seenKey(tour), state.status);
    }
  }, [state.status, run, tourId, storage]);

  useEffect(() => {
    const step = state.steps[state.index];

    if (state.value !== "active" || step === undefined || tourId === null) return;

    latest.current.props.onStepChange?.(step, state.index, tourId);
  }, [state.value, state.index, run, tourId]);

  const step = state.value === "inactive" ? null : (state.steps[state.index] ?? null);

  const tour = useMemo<TourApi>(
    () => ({
      start,
      startIfUnseen,
      next: () => dispatch({ type: "STEP.NEXT" }),
      prev: () => dispatch({ type: "STEP.PREV" }),
      skip: () => dispatch({ type: "SKIP" }),
      dismiss: () => dispatch({ type: "DISMISS" }),
      remeasure,
      handleBack,
      tourId: state.value === "inactive" ? null : tourId,
      state,
      step,
      progressText:
        state.value === "inactive" ? "" : labels.progress(state.index + 1, state.steps.length),
    }),
    [start, startIfUnseen, remeasure, handleBack, tourId, state, step, labels],
  );

  const overlay = useMemo<OverlayModel>(
    () => ({
      tour,
      labels,
      keyboard,
      zIndex,
      spot: !state.centered && spot !== null ? spot.rect : null,
      viewport,
      setViewport: onViewport,
      renderTooltip,
    }),
    [tour, labels, keyboard, zIndex, state.centered, spot, viewport, onViewport, renderTooltip],
  );

  return (
    <TourContext.Provider value={tour}>
      {children}
      <OverlayContext.Provider value={overlay}>
        <TourOverlay />
      </OverlayContext.Provider>
    </TourContext.Provider>
  );
}

export { useTour } from "./context";
