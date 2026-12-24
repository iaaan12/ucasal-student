import { describe, expect, it } from "vitest";

import {
  dedupeSnapshotItems,
  diffAcademicSnapshots,
  nextBackoffDelay,
  snapshotFingerprint,
} from "@/lib/sync/live-academic-sync";

describe("live academic sync helpers", () => {
  it("backs off at 30s, 60s, 120s and five minutes", () => {
    expect(nextBackoffDelay(0)).toBe(30_000);
    expect(nextBackoffDelay(1)).toBe(30_000);
    expect(nextBackoffDelay(2)).toBe(60_000);
    expect(nextBackoffDelay(3)).toBe(120_000);
    expect(nextBackoffDelay(10)).toBe(300_000);
  });

  it("detects additions, removals and relevant changes without diffing HTML", () => {
    const previous = [
      { id: "1", title: "Material", startAt: "2026-08-10", description: "old" },
      { id: "2", title: "A" },
    ];
    const next = [
      {
        id: "1",
        title: "Material",
        startAt: "2026-08-10",
        description: "new html",
      },
      { id: "3", title: "Nuevo" },
    ];
    const diff = diffAcademicSnapshots(previous, next);

    expect(diff.added.map((item) => item.id)).toEqual(["3"]);
    expect(diff.removed.map((item) => item.id)).toEqual(["2"]);
    expect(diff.changed).toEqual([]);
    expect(snapshotFingerprint(previous[0])).toBe(snapshotFingerprint(next[0]));
  });

  it("deduplicates repeated notification ids", () => {
    expect(
      dedupeSnapshotItems([
        { id: "n1", title: "uno" },
        { id: "n1", title: "repetida" },
        { id: "n2", title: "dos" },
      ]),
    ).toEqual([
      { id: "n1", title: "uno" },
      { id: "n2", title: "dos" },
    ]);
  });
});
