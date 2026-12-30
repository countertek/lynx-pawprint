import { useEffect, useState } from "@lynx-js/react";
import type { ReactNode } from "@lynx-js/react";
import { TourProvider, useTour } from "lynx-pawprint";

import { NOTES } from "./notes";
import { NOTES_TOUR } from "./tour";

import "./App.css";

function NotesScreen(): ReactNode {
  const tour = useTour();
  const [notes, setNotes] = useState(NOTES);
  const [opened, setOpened] = useState<string | null>(null);

  const addNote = (): void => {
    const id = `note-${notes.length + 1}`;

    setNotes([{ id, title: "Untitled", preview: "A new note" }, ...notes]);
    setOpened(id);
  };

  const { startIfUnseen } = tour;

  useEffect(() => {
    void startIfUnseen(NOTES_TOUR.id);
  }, [startIfUnseen]);

  return (
    <view className="screen">
      <view className="header">
        <text className="header-title">Notes</text>
        <view
          id="replay-tour"
          className="header-button"
          bindtap={() => tour.start(NOTES_TOUR.id)}
          accessibility-element={true}
          accessibility-label="Replay the tour"
        >
          <text className="header-button-label">?</text>
        </view>
        <view
          id="new-note"
          className="header-button header-button-primary"
          bindtap={addNote}
          accessibility-element={true}
          accessibility-label="New note"
        >
          <text className="header-button-label header-button-label-primary">+ New</text>
        </view>
      </view>
      <scroll-view className="list" scroll-orientation="vertical">
        {notes.map((note) => (
          <view
            key={note.id}
            id={note.id}
            className={opened === note.id ? "note note-opened" : "note"}
            bindtap={() => setOpened(note.id)}
          >
            <text className="note-title">{note.title}</text>
            <text className="note-preview">{note.preview}</text>
          </view>
        ))}
      </scroll-view>
      <view className="tabs">
        <view id="tab-notes" className="tab tab-current">
          <text className="tab-label tab-label-current">Notes</text>
        </view>
        <view id="tab-search" className="tab">
          <text className="tab-label">Search</text>
        </view>
        <view id="tab-settings" className="tab">
          <text className="tab-label">Settings</text>
        </view>
      </view>
    </view>
  );
}

export function App(): ReactNode {
  return (
    <TourProvider tours={[NOTES_TOUR]}>
      <NotesScreen />
    </TourProvider>
  );
}
