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
  /** The current target's rect relative to the Lynx view; null for a centred step or before the first measure. */
  readonly spot: Rect | null;
  /** Counts tour starts, so a replay never reuses sizes measured in an earlier run. */
  readonly run: number;
  readonly setViewport: (viewport: Size & { readonly x: number; readonly y: number }) => void;
  readonly viewport: (Size & { readonly x: number; readonly y: number }) | null;
  readonly renderTooltip: ((props: TooltipRenderProps) => ReactNode) | undefined;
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
