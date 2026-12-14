import { createContext, useContext } from "@lynx-js/react";
import type { ReactNode } from "@lynx-js/react";
import type { Context } from "react";

import type { Rect, Size } from "../core/index.js";
import type { TooltipRenderProps, TourApi, TourLabels } from "./types";

export interface OverlayModel {
  readonly tour: TourApi;
  readonly labels: TourLabels;
  readonly keyboard: boolean;
  readonly zIndex: number;
  /**
   * The hole's rect relative to the Lynx view: the current target's, or the last step's while
   * the next one resolves. Null for a centred step or before the first measure.
   */
  readonly spot: Rect | null;
  /** True when `spot` is the shown step's own target, so an interactive step may open the hole. */
  readonly spotCurrent: boolean;
  /** Counts tour starts, so a replay never reuses sizes measured in an earlier run. */
  readonly run: number;
  readonly setViewport: (viewport: Size & { readonly x: number; readonly y: number }) => void;
  readonly viewport: (Size & { readonly x: number; readonly y: number }) | null;
  readonly renderTooltip: ((props: TooltipRenderProps) => ReactNode) | undefined;
  /** Every change is a cut: no fades or glides. */
  readonly reducedMotion: boolean;
}

export const TourContext: Context<TourApi | null> = createContext<TourApi | null>(null);

export const OverlayContext: Context<OverlayModel | null> = createContext<OverlayModel | null>(
  null,
);

export function useTour(): TourApi {
  const tour = useContext(TourContext);

  if (tour === null) throw new Error("useTour() needs a <TourProvider> above it");

  return tour;
}
