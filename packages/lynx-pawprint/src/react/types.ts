import type { ReactNode } from "@lynx-js/react";

import type { OnTargetMissing, Rect, TourState, TourStatus, TourStep } from "../core/index.js";

/** A step as the ReactLynx layer takes it: title and body may be text or any ReactLynx node. */
export type Step = TourStep<ReactNode>;

export interface TourDefinition {
  readonly id: string;
  /** Bump it to show a changed tour again to people who saw the old one. */
  readonly version?: number;
  readonly steps: readonly Step[];
  readonly onTargetMissing?: OnTargetMissing;
}

/** Where "tour seen" records live. Values are the status the tour ended with. */
export interface TourStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export interface MeasureOptions {
  /** Scroll the target into view before measuring it; true when a step is entered. */
  readonly scroll: boolean;
}

/** Finds a step's target and returns its rect relative to the Lynx view, or null when nothing matches. */
export interface Measurer {
  measure(target: string, options: MeasureOptions): Promise<Rect | null>;
}

export interface TourLabels {
  readonly next: string;
  readonly back: string;
  readonly done: string;
  readonly skip: string;
  readonly close: string;
  readonly progress: (current: number, total: number) => string;
}

export interface TourApi {
  /** Starts a tour by id, at `index` (default 0), and returns whether it started. An unknown id, a tour with no steps or an index past its end leaves any running tour alone. */
  readonly start: (tourId: string, index?: number) => boolean;
  /** Starts a tour only when its storage holds no record for `tourId@version`; resolves whether it started. */
  readonly startIfUnseen: (tourId: string) => Promise<boolean>;
  readonly next: () => void;
  readonly prev: () => void;
  readonly skip: () => void;
  readonly dismiss: () => void;
  /** Measures the current target again, for a layout change the tour cannot see. */
  readonly remeasure: () => void;
  /** For a back button or gesture: dismisses a showing tour and returns true, or returns false. */
  readonly handleBack: () => boolean;
  readonly tourId: string | null;
  readonly state: TourState<ReactNode>;
  readonly step: Step | null;
  /** "2 of 3" for the current step among the steps the tour can show, from the progress label. Empty when no tour runs. */
  readonly progressText: string;
}

export interface TooltipRenderProps {
  readonly tour: TourApi;
  readonly step: Step;
  /** 0-based position of this step among the steps the tour can show. */
  readonly index: number;
  /** Number of steps the tour can show, excluding steps skipped for a missing target. */
  readonly total: number;
  readonly labels: TourLabels;
  /** Id of the element holding the step title, for `aria-labelledby`. */
  readonly titleId: string;
}

export type StatusListener = (status: TourStatus, tourId: string) => void;

export type StepListener = (step: Step, index: number, tourId: string) => void;
