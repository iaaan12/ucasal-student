import type { PendingItem } from "@/lib/academic/pending";

export type WeeklyPriority = {
  level: "high" | "medium" | "low";
  pendingIds: string[];
  courseId?: number;
  courseName: string;
  title: string;
  reason: string;
  reviewItems: string[];
};

export type WeeklySession = {
  day: string;
  durationMinutes: number;
  focus: string;
  pendingIds: string[];
};

export type WeeklyStudyPlan = {
  priorities: WeeklyPriority[];
  sessions: WeeklySession[];
};

type RawWeeklyPlan = {
  priorities: Array<{
    level: "high" | "medium" | "low";
    pendingIds: string[];
    title: string;
    reason: string;
    reviewItems: string[];
  }>;
  sessions: Array<{
    day: string;
    durationMinutes: number;
    focus: string;
    pendingIds: string[];
  }>;
};

export function sanitizeWeeklyPlan(
  raw: RawWeeklyPlan,
  pending: readonly PendingItem[],
  dailyMinutes: number,
): WeeklyStudyPlan {
  const byId = new Map(pending.map((item) => [item.id, item]));
  const allowedReviewItems = new Set(
    pending.flatMap((item) => [item.title, item.courseName]),
  );
  const priorities = raw.priorities.flatMap((priority) => {
    const pendingIds = priority.pendingIds.filter((id) => byId.has(id));
    const item = pendingIds.length ? byId.get(pendingIds[0]) : undefined;
    if (!item) return [];
    return [
      {
        level: priority.level,
        pendingIds,
        ...(item.courseId ? { courseId: item.courseId } : {}),
        courseName: item.courseName,
        title: item.title,
        reason: priority.reason,
        reviewItems: priority.reviewItems.filter((entry) =>
          allowedReviewItems.has(entry),
        ),
      } satisfies WeeklyPriority,
    ];
  });
  const sessions = raw.sessions.flatMap((session) => {
    const pendingIds = session.pendingIds.filter((id) => byId.has(id));
    const item = pendingIds.length ? byId.get(pendingIds[0]) : undefined;
    if (!item) return [];
    return [
      {
        day: session.day,
        durationMinutes: Math.min(dailyMinutes, session.durationMinutes),
        focus: item.title,
        pendingIds,
      } satisfies WeeklySession,
    ];
  });
  return { priorities, sessions };
}
