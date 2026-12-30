type Announce = (options: { content: string }, callback: () => void) => void;

interface LynxWithAnnounce {
  readonly accessibilityAnnounce?: Announce;
}

function ignore(): void {}

/** Moves screen-reader focus to an element and reads `text` aloud where the host can. */
export function focusAndAnnounce(elementId: string, text: string): void {
  lynx
    .createSelectorQuery()
    .select(`#${elementId}`)
    .invoke({ method: "requestAccessibilityFocus" })
    .exec();

  // SAFETY: Only some Lynx hosts provide accessibilityAnnounce; @lynx-js/types omits it, and optional chaining guards its absence.
  const host = lynx as typeof lynx & LynxWithAnnounce;

  host.accessibilityAnnounce?.({ content: text }, ignore);
}
