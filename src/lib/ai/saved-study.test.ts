import { describe, expect, it } from "vitest";

import {
  isSavedArtifactStale,
  studySourceHash,
  upsertSavedArtifact,
  type SavedStudyArtifact,
} from "@/lib/ai/saved-study";

const artifact: SavedStudyArtifact = {
  id: "summary:1844:unit-6",
  userId: 9,
  courseId: 1844,
  kind: "summary",
  title: "Unidad VI",
  sourceIds: ["module:1"],
  contentHash: "hash-a",
  model: "model",
  createdAt: 1,
  payload: { overview: "Texto" },
};

describe("saved AI study artifacts", () => {
  it("detects when selected source content changed", () => {
    expect(isSavedArtifactStale(artifact, "hash-a")).toBe(false);
    expect(isSavedArtifactStale(artifact, "hash-b")).toBe(true);
  });

  it("updates an artifact without mixing users", () => {
    const otherUser = { ...artifact, userId: 10, contentHash: "other" };
    const updated = { ...artifact, contentHash: "hash-b" };
    const next = upsertSavedArtifact([artifact, otherUser], updated);

    expect(next).toHaveLength(2);
    expect(next.find((item) => item.userId === 9)?.contentHash).toBe("hash-b");
    expect(next.find((item) => item.userId === 10)?.contentHash).toBe("other");
  });

  it("hashes source ids and content deterministically", async () => {
    const first = await studySourceHash([
      { id: "b", text: "Dos" },
      { id: "a", text: "Uno" },
    ]);
    const reordered = await studySourceHash([
      { id: "a", text: "Uno" },
      { id: "b", text: "Dos" },
    ]);
    const changed = await studySourceHash([{ id: "a", text: "Cambiado" }]);

    expect(first).toBe(reordered);
    expect(first).not.toBe(changed);
  });
});
