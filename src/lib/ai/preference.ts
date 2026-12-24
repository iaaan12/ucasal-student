import {
  getAcademicSnapshot,
  putAcademicSnapshot,
} from "@/lib/storage/academic-store";

export async function readAiPreference(userId: number): Promise<boolean> {
  const stored = await getAcademicSnapshot<{ enabled: boolean }>(
    userId,
    "ai-preferences",
  );
  return stored?.enabled ?? true;
}

export async function writeAiPreference(
  userId: number,
  enabled: boolean,
): Promise<void> {
  await putAcademicSnapshot(userId, "ai-preferences", { enabled });
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel(`ucasal:user:${userId}:sync`);
    channel.postMessage({ type: "ai-preference", enabled });
    channel.close();
  }
}
