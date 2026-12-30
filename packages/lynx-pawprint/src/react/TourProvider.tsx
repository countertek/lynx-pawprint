import {
  useCallback,
  useEffect,
  useGlobalProps,
  useLynxGlobalEventListener,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "@lynx-js/react";
import type { ReactNode } from "@lynx-js/react";

import { initialTourState, settleBeforeShow, tourProgress, tourReducer } from "../core/index.js";
import type { Rect, Size, TourEvent, TourState } from "../core/index.js";
import { OverlayContext, TourContext } from "./context";
import type { OverlayModel } from "./context";
import { DEFAULT_LABELS } from "./labels";
import { selectorQueryMeasurer } from "./measurer";
import { memoryStorage, seenKey } from "./storage";
import { TourOverlay } from "./TourOverlay";
import type {
  Measurer,
  StatusListener,
  Step,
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
  /**
   * Turns off the overlay's fades and glides, so every change is a cut. Left unset, it follows
   * `prefersReducedMotion` in the host's globalProps; Lynx has no reduced-motion query of its own.
   */
  readonly reducedMotion?: boolean;
}

type ProviderEvent =
  | TourEvent<ReactNode>
  | { readonly type: "LOAD"; readonly state: TourState<ReactNode> };

function providerReducer(state: TourState<ReactNode>, event: ProviderEvent): TourState<ReactNode> {
  return event.type === "LOAD" ? event.state : tourReducer(state, event);
}

const IDLE: TourState<ReactNode> = initialTourState<ReactNode>([]);

type Viewport = Size & { readonly x: number; readonly y: number };

interface ProbeResult {
  readonly present: readonly number[];
  readonly missing: readonly number[];
}

/**
 * Checks which targeted steps (other than `excludeIndex`, and excluding steps with `beforeShow`
 * whose targets may only appear once `beforeShow` runs) exist in the view, without scrolling.
 */
function probeTargets(
  steps: readonly Step[],
  measurer: Measurer,
  excludeIndex: number,
): Promise<ProbeResult> {
  const byTarget = new Map<string, number[]>();

  for (let i = 0; i < steps.length; i += 1) {
    if (i === excludeIndex) continue;

    const candidate = steps[i];

    if (candidate?.target === undefined || candidate.beforeShow !== undefined) continue;

    const indices = byTarget.get(candidate.target);

    if (indices === undefined) byTarget.set(candidate.target, [i]);
    else indices.push(i);
  }

  if (byTarget.size === 0) return Promise.resolve({ present: [], missing: [] });

  const entries = [...byTarget.entries()];

  return Promise.all(
    entries.map(([target]) => measurer.measure(target, { scroll: false }).catch(() => null)),
  ).then((rects) => {
    const present: number[] = [];
    const missing: number[] = [];

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];

      if (entry === undefined) continue;

      const bucket = rects[i] === null ? missing : present;

      for (const stepIndex of entry[1]) bucket.push(stepIndex);
    }

    return { present, missing };
  });
}

export function TourProvider(props: TourProviderProps): ReactNode {
  const {
    children,
    keyboard = true,
    zIndex = 1000,
    measurer = selectorQueryMeasurer,
    renderTooltip,
  } = props;

  // SAFETY: Lynx globalProps is an untyped host bag; only prefersReducedMotion === true is read.
  const globalProps = useGlobalProps() as { readonly prefersReducedMotion?: unknown } | undefined;
  const reducedMotion = props.reducedMotion ?? globalProps?.prefersReducedMotion === true;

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

  // Adapters and callbacks are read from here, never from effect dependencies, so a parent
  // passing an inline storage or measurer object does not re-run status or resolving effects.
  const latest = useRef({ state, tourId, run, props, measurer, storage });
  latest.current = { state, tourId, run, props, measurer, storage };

  // Bumped by every measure and every start; a measure applies its answer only while it is still
  // the newest, so an older answer cannot overwrite a newer spotlight.
  const measureSeq = useRef(0);
  // Bumped by every re-probe and every start; kept apart from measureSeq so a background probe
  // never cancels a spotlight remeasure.
  const probeSeq = useRef(0);
  const probedRun = useRef<number | null>(null);
  const lastViewport = useRef<Viewport | null>(null);

  const start = useCallback((id: string, index = 0) => {
    const tour = latest.current.props.tours.find((candidate) => candidate.id === id);

    if (tour === undefined) return false;

    const started = tourReducer(initialTourState(tour.steps, tour.onTargetMissing), {
      type: "START",
      index,
    });

    // A tour with no steps or an index past its end leaves any running tour alone.
    if (started.value === "inactive") return false;

    measureSeq.current += 1;
    probeSeq.current += 1;
    probedRun.current = null;
    setTourId(id);
    setRun((n) => n + 1);
    setSpot(null);
    dispatch({ type: "LOAD", state: started });

    return true;
  }, []);

  const startIfUnseen = useCallback(
    async (id: string) => {
      const tour = latest.current.props.tours.find((candidate) => candidate.id === id);

      if (tour === undefined) return false;

      if ((await latest.current.storage.get(seenKey(tour))) !== null) return false;

      return start(id);
    },
    [start],
  );

  const remeasure = useCallback(() => {
    const { state: current, run: currentRun } = latest.current;

    if (current.value !== "active") return;

    const target = current.steps[current.index]?.target;

    if (target !== undefined) {
      const index = current.index;
      const seq = (measureSeq.current += 1);

      latest.current.measurer.measure(target, { scroll: false }).then(
        (rect) => {
          const now = latest.current.state;

          if (
            rect !== null &&
            seq === measureSeq.current &&
            now.value === "active" &&
            now.index === index
          )
            setSpot({ index, rect });
        },
        // A failed remeasure keeps the last good spotlight; the next resize or step measures again.
        () => {},
      );
    }

    if (current.onTargetMissing === "skip") {
      const seq = (probeSeq.current += 1);

      void probeTargets(current.steps, latest.current.measurer, current.index).then((probed) => {
        if (
          seq === probeSeq.current &&
          latest.current.run === currentRun &&
          latest.current.state.value === "active" &&
          (probed.present.length > 0 || probed.missing.length > 0)
        )
          dispatch({ type: "TARGETS.PROBED", present: probed.present, missing: probed.missing });
      });
    }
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
      const current = lastViewport.current;

      if (
        current !== null &&
        current.x === next.x &&
        current.y === next.y &&
        current.width === next.width &&
        current.height === next.height
      )
        return;

      lastViewport.current = next;
      setViewport(next);

      if (current !== null && (current.width !== next.width || current.height !== next.height))
        remeasure();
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

    const seq = (measureSeq.current += 1);
    const isCurrent = (): boolean => live && seq === measureSeq.current;

    void (async () => {
      await settleBeforeShow(step);

      if (!isCurrent()) return;

      // A measurer that rejects counts as a missing target, so the tour never sticks in resolving.
      const rectPromise =
        step.target === undefined
          ? null
          : latest.current.measurer.measure(step.target, { scroll: true }).catch(() => null);

      // Probe the rest of the tour once on start (and again after a step's beforeShow may have
      // mounted or unmounted targets) so the first shown step already reports the reachable total.
      const shouldProbe =
        state.onTargetMissing === "skip" &&
        (probedRun.current !== run || step.beforeShow !== undefined);

      const probePromise = shouldProbe
        ? probeTargets(state.steps, latest.current.measurer, index)
        : null;

      const [rect, probed] = await Promise.all([rectPromise, probePromise]);

      if (!isCurrent()) return;

      if (probed !== null) {
        probedRun.current = run;

        if (probed.present.length > 0 || probed.missing.length > 0)
          dispatch({ type: "TARGETS.PROBED", present: probed.present, missing: probed.missing });
      }

      if (step.target === undefined) {
        // A centred step has no hole, so the next step must not take an older one as its last.
        setSpot(null);
        dispatch({ type: "TARGET.RESOLVED", index });

        return;
      }

      if (rect === null) {
        setSpot(null);
        dispatch({ type: "TARGET.NOT_FOUND", index });

        return;
      }

      setSpot({ index, rect });
      dispatch({ type: "TARGET.RESOLVED", index });
    })();

    return () => {
      live = false;
    };
  }, [state.value, state.index, state.steps, state.onTargetMissing, run]);

  useEffect(() => {
    if (state.status === null || tourId === null) return;

    latest.current.props.onStatusChange?.(state.status, tourId);

    if (
      state.status === "completed" ||
      state.status === "skipped" ||
      state.status === "dismissed"
    ) {
      const tour = latest.current.props.tours.find((candidate) => candidate.id === tourId);

      // A failed write only means the tour may show again; the ending itself already happened.
      if (tour !== undefined)
        latest.current.storage.set(seenKey(tour), state.status).catch(() => {});
    }
  }, [state.status, run, tourId]);

  useEffect(() => {
    const step = state.steps[state.index];

    if (state.value !== "active" || step === undefined || tourId === null) return;

    latest.current.props.onStepChange?.(step, state.index, tourId);
  }, [state.value, state.index, state.steps, run, tourId]);

  const step = state.value === "inactive" ? null : (state.steps[state.index] ?? null);

  const tour = useMemo<TourApi>(() => {
    const progress = tourProgress(state);

    return {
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
        state.value === "inactive" || progress.total === 0
          ? ""
          : labels.progress(progress.current, progress.total),
    };
  }, [start, startIfUnseen, remeasure, handleBack, tourId, state, step, labels]);

  const overlay = useMemo<OverlayModel>(
    () => ({
      tour,
      labels,
      keyboard,
      zIndex,
      // While the next step resolves, the last step's hole stays up, so the dim never drops
      // between steps; the overlay covers it until the new step's own rect arrives.
      spot:
        spot === null ||
        (state.value === "active" && (state.centered || spot.index !== state.index))
          ? null
          : spot.rect,
      spotCurrent: state.value === "active" && spot?.index === state.index,
      run,
      viewport,
      setViewport: onViewport,
      renderTooltip,
      reducedMotion,
    }),
    [
      tour,
      labels,
      keyboard,
      zIndex,
      state,
      spot,
      run,
      viewport,
      onViewport,
      renderTooltip,
      reducedMotion,
    ],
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
