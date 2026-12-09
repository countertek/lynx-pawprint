import type { TourDefinition } from "lynx-pawprint";

export const NOTES_TOUR: TourDefinition = {
  id: "notes-intro",
  version: 1,
  steps: [
    {
      id: "new-note",
      target: "#new-note",
      title: "Write a note",
      body: "Tap here to start a new note.",
      placement: "bottom-end",
    },
    {
      id: "note-2",
      target: "#note-2",
      title: "Open a note",
      body: "Tap any note to read or edit it. Try this one.",
      placement: "bottom",
      interactive: true,
    },
    {
      id: "settings",
      target: "#tab-settings",
      title: "Settings live here",
      body: "Change the theme, sync and backups.",
      placement: "bottom",
    },
  ],
};
