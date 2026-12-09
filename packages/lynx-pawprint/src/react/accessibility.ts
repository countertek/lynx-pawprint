type Announce = (options: { content: string }, callback: () => void) => void;

function isAnnounce(value: unknown): value is Announce {
  return typeof value === "function";
}

function ignore(): void {}

/** Moves screen-reader focus to an element and reads `text` aloud where the host can. */
export function focusAndAnnounce(elementId: string, text: string): void {
  lynx
    .createSelectorQuery()
    .select(`#${elementId}`)
    .invoke({ method: "requestAccessibilityFocus" })
    .exec();

  // Only some hosts have accessibilityAnnounce, and @lynx-js/types does not declare it.
  const announce: unknown = Reflect.get(lynx, "accessibilityAnnounce");

  if (isAnnounce(announce)) announce.call(lynx, { content: text }, ignore);
}
