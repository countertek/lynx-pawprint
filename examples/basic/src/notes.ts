export interface Note {
  readonly id: string;
  readonly title: string;
  readonly preview: string;
}

export const NOTES: readonly Note[] = [
  { id: "note-1", title: "Groceries", preview: "Oat milk, lemons, rice, coffee beans" },
  { id: "note-2", title: "Trip to Kyoto", preview: "Book the ryokan, check train times" },
  { id: "note-3", title: "Book club", preview: "Finish chapters 7 to 9 before Thursday" },
  { id: "note-4", title: "Bike repair", preview: "Rear brake squeaks; ask about new pads" },
  { id: "note-5", title: "Gift ideas", preview: "A plant, a good notebook, concert tickets" },
  { id: "note-6", title: "Recipes to try", preview: "Miso soup, shakshuka, lemon pasta" },
  { id: "note-7", title: "Weekend", preview: "Laundry, call grandma, plan the hike" },
  { id: "note-8", title: "Reading list", preview: "Three essays and the new short story" },
];
