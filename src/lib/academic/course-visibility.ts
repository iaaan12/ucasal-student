import {
  getAcademicSnapshot,
  putAcademicSnapshot,
} from "@/lib/storage/academic-store";

export type HiddenCoursePreference = {
  userId: number;
  courseId: number;
  hiddenAt: number;
};

type CourseIdentity = { id: number };
type CourseScoped = { courseId?: number };

export const HIDDEN_COURSES_COLLECTION = "hidden-courses" as const;

export function hiddenCoursePreference(
  userId: number,
  courseId: number,
  hiddenAt = Date.now(),
): HiddenCoursePreference {
  return { userId, courseId, hiddenAt };
}

export function isCourseHidden(
  preferences: readonly HiddenCoursePreference[],
  userId: number,
  courseId: number,
): boolean {
  return preferences.some(
    (preference) =>
      preference.userId === userId && preference.courseId === courseId,
  );
}

export function filterVisibleCourses<T extends CourseIdentity>(
  courses: readonly T[],
  preferences: readonly HiddenCoursePreference[],
  userId: number,
): T[] {
  return courses.filter(
    (course) => !isCourseHidden(preferences, userId, course.id),
  );
}

export function filterVisibleCourseScoped<T extends CourseScoped>(
  items: readonly T[],
  preferences: readonly HiddenCoursePreference[],
  userId: number,
): T[] {
  return items.filter(
    (item) =>
      item.courseId === undefined ||
      !isCourseHidden(preferences, userId, item.courseId),
  );
}

export function mergeHiddenCoursePreferences(
  current: readonly HiddenCoursePreference[],
  incoming: readonly HiddenCoursePreference[],
): HiddenCoursePreference[] {
  const byIdentity = new Map<string, HiddenCoursePreference>();
  [...current, ...incoming].forEach((preference) => {
    byIdentity.set(`${preference.userId}:${preference.courseId}`, preference);
  });
  return [...byIdentity.values()].sort(
    (left, right) => left.courseId - right.courseId,
  );
}

export function removeHiddenCoursePreference(
  preferences: readonly HiddenCoursePreference[],
  userId: number,
  courseId: number,
): HiddenCoursePreference[] {
  return preferences.filter(
    (preference) =>
      preference.userId !== userId || preference.courseId !== courseId,
  );
}

function visibilityChannel(userId: number): BroadcastChannel | null {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
    return null;
  }
  return new BroadcastChannel(`ucasal:user:${userId}:sync`);
}

function emitVisibilityEvent(
  userId: number,
  courseId: number,
  hidden: boolean,
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("ucasal-course-visibility", {
      detail: { userId, courseId, hidden },
    }),
  );
}

export async function readHiddenCoursePreferences(
  userId: number,
): Promise<HiddenCoursePreference[]> {
  const stored = await getAcademicSnapshot<HiddenCoursePreference[]>(
    userId,
    HIDDEN_COURSES_COLLECTION,
  );
  if (!Array.isArray(stored)) return [];
  return stored.filter(
    (preference) =>
      preference?.userId === userId &&
      Number.isInteger(preference.courseId) &&
      preference.courseId > 0,
  );
}

export async function hideCourse(
  userId: number,
  courseId: number,
): Promise<HiddenCoursePreference[]> {
  const next = mergeHiddenCoursePreferences(
    await readHiddenCoursePreferences(userId),
    [hiddenCoursePreference(userId, courseId)],
  );
  await putAcademicSnapshot(userId, HIDDEN_COURSES_COLLECTION, next);
  const persisted = await readHiddenCoursePreferences(userId);
  if (!isCourseHidden(persisted, userId, courseId)) {
    throw new Error("COURSE_VISIBILITY_PERSISTENCE_FAILED");
  }
  const channel = visibilityChannel(userId);
  emitVisibilityEvent(userId, courseId, true);
  channel?.postMessage({
    type: "course-visibility-changed",
    userId,
    courseId,
    hidden: true,
  });
  channel?.close();
  return next;
}

export async function restoreCourse(
  userId: number,
  courseId: number,
): Promise<HiddenCoursePreference[]> {
  const next = removeHiddenCoursePreference(
    await readHiddenCoursePreferences(userId),
    userId,
    courseId,
  );
  await putAcademicSnapshot(userId, HIDDEN_COURSES_COLLECTION, next);
  const persisted = await readHiddenCoursePreferences(userId);
  if (isCourseHidden(persisted, userId, courseId)) {
    throw new Error("COURSE_VISIBILITY_PERSISTENCE_FAILED");
  }
  const channel = visibilityChannel(userId);
  emitVisibilityEvent(userId, courseId, false);
  channel?.postMessage({
    type: "course-visibility-changed",
    userId,
    courseId,
    hidden: false,
  });
  channel?.close();
  return next;
}
