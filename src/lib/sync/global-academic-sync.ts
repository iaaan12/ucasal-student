import { detectCourseUpdates } from "@/lib/academic/updates";
import { recordAcademicUpdates } from "@/lib/academic/update-store";
import type { CourseSection } from "@/lib/moodle/types";
import { indexCourseContent } from "@/lib/search/search-store";
import {
  getAcademicSnapshot,
  putAcademicSnapshot,
} from "@/lib/storage/academic-store";

export const ACADEMIC_SYNC_INTERVAL_MS = 10 * 60 * 1_000;
export const VISIBILITY_COOLDOWN_MS = 60 * 1_000;

export type SingleCourseSyncResult = {
  courseId: number;
  success: boolean;
  isBaseline: boolean;
  updatesCreated: number;
  error?: string;
};

export type GlobalSyncResult = {
  startedAt: number;
  finishedAt: number;
  coursesTotal: number;
  coursesSynced: number;
  coursesFailed: number;
  updatesCreated: number;
  failures: Array<{
    courseId: number;
    category: string;
  }>;
  trigger: string;
};

// In-memory per-course single-flight map: userId:courseId -> Promise<SingleCourseSyncResult>
const activeCourseSyncs = new Map<string, Promise<SingleCourseSyncResult>>();

// Global single-flight map: userId -> Promise<GlobalSyncResult>
const activeGlobalSyncs = new Map<string, Promise<GlobalSyncResult>>();

// Memory timestamp of last global sync per user
const lastGlobalSyncTime = new Map<number, number>();

export function _resetSyncState(): void {
  activeCourseSyncs.clear();
  activeGlobalSyncs.clear();
  lastGlobalSyncTime.clear();
}

function courseSyncKey(userId: number, courseId: number): string {
  return `${userId}:${courseId}`;
}

function safeUserChannel(userId: number): BroadcastChannel | null {
  if (typeof window === "undefined" || !("BroadcastChannel" in window)) {
    return null;
  }
  return new BroadcastChannel(`ucasal:user:${userId}:sync`);
}

/**
 * PRIMITIVE OBLIGATORIA DE MUTACIÓN DE SNAPSHOTS POR CURSO
 * Todas las peticiones (sync global, página de materia, polling) DEBEN llamar
 * a esta primitive para evitar carreras y escrituras duplicadas.
 */
export async function syncCourseAcademicState(input: {
  userId: number;
  courseId: number;
  courseName: string;
  fetchSections?: () => Promise<CourseSection[]>;
  abortSignal?: AbortSignal;
}): Promise<SingleCourseSyncResult> {
  const key = courseSyncKey(input.userId, input.courseId);
  const existingPromise = activeCourseSyncs.get(key);
  if (existingPromise) {
    return existingPromise;
  }

  const syncPromise = (async (): Promise<SingleCourseSyncResult> => {
    if (input.abortSignal?.aborted) {
      return {
        courseId: input.courseId,
        success: false,
        isBaseline: false,
        updatesCreated: 0,
        error: "ABORTED",
      };
    }

    try {
      // 1. Read previous snapshot
      const previousSnapshot = await getAcademicSnapshot<CourseSection[]>(
        input.userId,
        "course-content",
        String(input.courseId),
      );

      // 2. Fetch current content (using custom fetcher or internal API endpoint)
      let currentSections: CourseSection[] | null = null;
      if (input.fetchSections) {
        currentSections = await input.fetchSections();
      } else {
        const response = await fetch(`/api/courses/${input.courseId}/content`, {
          cache: "no-store",
          signal: input.abortSignal,
        });
        if (!response.ok) {
          throw new Error(`HTTP_${response.status}`);
        }
        const payload = (await response.json()) as {
          sections?: CourseSection[];
        };
        if (Array.isArray(payload.sections)) {
          currentSections = payload.sections;
        }
      }

      // Check if response was valid and non-empty
      if (!currentSections) {
        throw new Error("INVALID_COURSE_SECTIONS");
      }

      if (input.abortSignal?.aborted) {
        return {
          courseId: input.courseId,
          success: false,
          isBaseline: false,
          updatesCreated: 0,
          error: "ABORTED",
        };
      }

      let updatesCreated = 0;
      const isBaseline = previousSnapshot === null;

      // 3. Diff and detect updates if previous snapshot exists
      if (previousSnapshot && previousSnapshot.length > 0) {
        const detected = detectCourseUpdates({
          userId: input.userId,
          courseId: input.courseId,
          courseName: input.courseName,
          previousSections: previousSnapshot,
          currentSections,
          detectedAt: Date.now(),
        });

        if (detected.length > 0) {
          const recorded = await recordAcademicUpdates(input.userId, detected);
          updatesCreated = recorded.length;
        }
      }

      // 4. Index search and save new snapshot atomically
      await indexCourseContent({
        userId: input.userId,
        courseId: input.courseId,
        courseName: input.courseName,
        sections: currentSections,
      });

      await putAcademicSnapshot(
        input.userId,
        "course-content",
        currentSections,
        String(input.courseId),
      );

      // 5. Emit BroadcastChannel event with minimal metadata
      const channel = safeUserChannel(input.userId);
      channel?.postMessage({
        type: "academic-state-updated",
        userId: input.userId,
        courseId: input.courseId,
        updatesCreated,
        finishedAt: Date.now(),
      });
      channel?.close();

      return {
        courseId: input.courseId,
        success: true,
        isBaseline,
        updatesCreated,
      };
    } catch (err) {
      // In case of network error, 500, or timeout:
      // DO NOT replace previous snapshot with empty array! Keep existing snapshot intact.
      return {
        courseId: input.courseId,
        success: false,
        isBaseline: false,
        updatesCreated: 0,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      activeCourseSyncs.delete(key);
    }
  })();

  activeCourseSyncs.set(key, syncPromise);
  return syncPromise;
}

/**
 * Queue runner with concurrency control (processes limit items in parallel)
 */
async function mapConcurrent<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const i = index++;
      results[i] = await fn(items[i]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () =>
    worker(),
  );
  await Promise.all(workers);
  return results;
}

/**
 * COORDINADOR DE SINCRONIZACIÓN GLOBAL DE MATERIAS
 */
export async function syncGlobalAcademicState(input: {
  userId: number;
  courses: ReadonlyArray<{ id: number; name: string }>;
  activeCourseIds?: ReadonlyArray<number>;
  trigger?: string;
  bypassCooldown?: boolean;
  concurrency?: number;
  abortSignal?: AbortSignal;
  fetchSections?: (courseId: number) => Promise<CourseSection[]>;
}): Promise<GlobalSyncResult> {
  const trigger = input.trigger ?? "manual";
  const activeIds = input.activeCourseIds
    ? new Set(input.activeCourseIds)
    : undefined;
  const courses = activeIds
    ? input.courses.filter((course) => activeIds.has(course.id))
    : input.courses;
  const syncKey = String(input.userId);

  // Single-flight in memory
  const existingGlobal = activeGlobalSyncs.get(syncKey);
  if (existingGlobal) {
    return existingGlobal;
  }

  // Cooldown check for visibility / polling unless bypassed
  const lastRun = lastGlobalSyncTime.get(input.userId) ?? 0;
  const now = Date.now();
  if (
    !input.bypassCooldown &&
    now - lastRun < VISIBILITY_COOLDOWN_MS &&
    trigger !== "startup"
  ) {
    return {
      startedAt: now,
      finishedAt: now,
      coursesTotal: courses.length,
      coursesSynced: 0,
      coursesFailed: 0,
      updatesCreated: 0,
      failures: [],
      trigger: `${trigger}_skipped_cooldown`,
    };
  }

  const globalPromise = (async (): Promise<GlobalSyncResult> => {
    const startedAt = Date.now();
    lastGlobalSyncTime.set(input.userId, startedAt);

    const failures: Array<{ courseId: number; category: string }> = [];
    let coursesSynced = 0;
    let totalUpdatesCreated = 0;

    const concurrency = input.concurrency ?? 3;

    // Run per-course sync primitive with concurrency limit
    const courseResults = await mapConcurrent(
      courses,
      concurrency,
      async (course) => {
        if (input.abortSignal?.aborted) {
          return {
            courseId: course.id,
            success: false,
            isBaseline: false,
            updatesCreated: 0,
            error: "ABORTED",
          };
        }
        return syncCourseAcademicState({
          userId: input.userId,
          courseId: course.id,
          courseName: course.name,
          fetchSections: input.fetchSections
            ? () => input.fetchSections!(course.id)
            : undefined,
          abortSignal: input.abortSignal,
        });
      },
    );

    for (const res of courseResults) {
      if (res.success) {
        coursesSynced++;
        totalUpdatesCreated += res.updatesCreated;
      } else {
        failures.push({
          courseId: res.courseId,
          category: res.error ?? "SYNC_FAILED",
        });
      }
    }

    const finishedAt = Date.now();
    const result: GlobalSyncResult = {
      startedAt,
      finishedAt,
      coursesTotal: courses.length,
      coursesSynced,
      coursesFailed: failures.length,
      updatesCreated: totalUpdatesCreated,
      failures,
      trigger,
    };

    // Store diagnostic status in snapshot for /dev/qa
    await putAcademicSnapshot(
      input.userId,
      "global-sync-status",
      result,
      "latest",
    );

    // Emit global completion event via BroadcastChannel
    const channel = safeUserChannel(input.userId);
    channel?.postMessage({
      type: "global-sync-complete",
      userId: input.userId,
      trigger,
      coursesSynced,
      updatesCreated: totalUpdatesCreated,
      finishedAt,
    });
    channel?.close();

    return result;
  })();

  activeGlobalSyncs.set(syncKey, globalPromise);
  try {
    return await globalPromise;
  } finally {
    activeGlobalSyncs.delete(syncKey);
  }
}
