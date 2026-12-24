export const DEFAULT_NOTIFICATION_INTERVAL_MS = 30_000;
export const DEFAULT_ACADEMIC_INTERVAL_MS = 60_000;
export const MAX_BACKOFF_MS = 5 * 60_000;

export type SnapshotItem = {
  id: string | number;
  [key: string]: unknown;
};

export type SnapshotDiff<T extends SnapshotItem> = {
  added: T[];
  removed: T[];
  changed: T[];
};

export function nextBackoffDelay(
  failureCount: number,
  baseDelayMs = DEFAULT_NOTIFICATION_INTERVAL_MS,
): number {
  if (failureCount <= 0) return baseDelayMs;
  return Math.min(
    MAX_BACKOFF_MS,
    baseDelayMs * 2 ** Math.min(failureCount - 1, 4),
  );
}

function relevantValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(relevantValue);
  }
  if (!value || typeof value !== "object") {
    return value;
  }

  const record = value as Record<string, unknown>;
  return Object.keys(record)
    .filter(
      (key) => !["description", "message", "content", "html"].includes(key),
    )
    .sort()
    .reduce<Record<string, unknown>>((result, key) => {
      result[key] = relevantValue(record[key]);
      return result;
    }, {});
}

export function snapshotFingerprint(item: SnapshotItem): string {
  return JSON.stringify(relevantValue(item));
}

export function dedupeSnapshotItems<T extends SnapshotItem>(
  items: readonly T[],
): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const id = String(item.id);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export function diffAcademicSnapshots<T extends SnapshotItem>(
  previous: readonly T[],
  next: readonly T[],
): SnapshotDiff<T> {
  const previousById = new Map(previous.map((item) => [String(item.id), item]));
  const nextById = new Map(next.map((item) => [String(item.id), item]));

  return {
    added: next.filter((item) => !previousById.has(String(item.id))),
    removed: previous.filter((item) => !nextById.has(String(item.id))),
    changed: next.filter((item) => {
      const oldItem = previousById.get(String(item.id));
      return (
        oldItem !== undefined &&
        snapshotFingerprint(oldItem) !== snapshotFingerprint(item)
      );
    }),
  };
}
