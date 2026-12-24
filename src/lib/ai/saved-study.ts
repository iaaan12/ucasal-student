export type SavedStudyArtifact = {
  id: string;
  userId: number;
  courseId?: number;
  kind: "summary" | "flashcards" | "practice" | "study-plan";
  title: string;
  sourceIds: string[];
  contentHash: string;
  model: string;
  createdAt: number;
  payload: unknown;
};

export function isSavedArtifactStale(
  artifact: SavedStudyArtifact,
  currentContentHash: string,
): boolean {
  return artifact.contentHash !== currentContentHash;
}

export function upsertSavedArtifact(
  artifacts: readonly SavedStudyArtifact[],
  next: SavedStudyArtifact,
): SavedStudyArtifact[] {
  const key = `${next.userId}:${next.id}`;
  const byKey = new Map(
    artifacts.map((artifact) => [
      `${artifact.userId}:${artifact.id}`,
      artifact,
    ]),
  );
  byKey.set(key, next);
  return Array.from(byKey.values()).sort(
    (left, right) => right.createdAt - left.createdAt,
  );
}

export async function studySourceHash(
  sources: ReadonlyArray<{ id: string; text: string }>,
): Promise<string> {
  const canonical = [...sources]
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((source) => `${source.id}\u0000${source.text}`)
    .join("\u0001");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonical),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
