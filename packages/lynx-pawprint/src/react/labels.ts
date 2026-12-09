import type { TourLabels } from "./types";

export const DEFAULT_LABELS: TourLabels = {
  next: "Next",
  back: "Back",
  done: "Done",
  skip: "Skip",
  close: "Close tour",
  progress: (current, total) => `${current} of ${total}`,
};
