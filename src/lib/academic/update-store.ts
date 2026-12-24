import {
  markAcademicUpdateSeen,
  mergeAcademicUpdates,
  type AcademicUpdate,
} from "@/lib/academic/updates";
import {
  getAcademicSnapshot,
  putAcademicSnapshot,
} from "@/lib/storage/academic-store";

export async function readAcademicUpdates(
  userId: number,
): Promise<AcademicUpdate[]> {
  return (await getAcademicSnapshot<AcademicUpdate[]>(userId, "updates")) ?? [];
}

export async function recordAcademicUpdates(
  userId: number,
  detected: readonly AcademicUpdate[],
): Promise<AcademicUpdate[]> {
  const current = await readAcademicUpdates(userId);
  const merged = mergeAcademicUpdates(current, detected).slice(0, 500);
  await putAcademicSnapshot(userId, "updates", merged);
  return merged;
}

export async function seeAcademicUpdate(
  userId: number,
  updateId: string,
): Promise<AcademicUpdate[]> {
  const current = await readAcademicUpdates(userId);
  const next = markAcademicUpdateSeen(current, updateId);
  await putAcademicSnapshot(userId, "updates", next);
  return next;
}
