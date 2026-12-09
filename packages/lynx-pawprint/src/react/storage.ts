import type { TourDefinition, TourStorage } from "./types";

/** Keeps "tour seen" records for the life of the JS context; the default storage. */
export function memoryStorage(): TourStorage {
  const records = new Map<string, string>();

  return {
    get: (key) => Promise.resolve(records.get(key) ?? null),
    set: (key, value) => {
      records.set(key, value);

      return Promise.resolve();
    },
  };
}

export function seenKey(tour: Pick<TourDefinition, "id" | "version">): string {
  return `${tour.id}@${tour.version ?? 1}`;
}
