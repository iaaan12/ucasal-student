import { ACADEMIC_TIME_ZONE } from "@/lib/moodle/academic";
import type { AcademicEvent } from "@/lib/moodle/types";
import { resolveAcademicDestination } from "@/lib/academic/routing";

export type PendingItemType = "assignment" | "quiz" | "activity" | "event";

export type PendingItem = {
  id: string;
  type: PendingItemType;
  courseId?: number;
  courseName: string;
  title: string;
  dueAt?: string;
  openAt?: string;
  closeAt?: string;
  completed?: boolean;
  submitted?: boolean;
  overdue: boolean;
  url?: string;
};

export type PendingDateGroup =
  "overdue" | "today" | "tomorrow" | "thisWeek" | "upcoming" | "undated";

export type PendingFilter =
  "all" | "assignments" | "quizzes" | "overdue" | "completed";

function localDayValue(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ACADEMIC_TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return Date.UTC(year, month - 1, day);
}

export function groupPendingDate(
  value: string | undefined,
  now = new Date(),
): PendingDateGroup {
  if (!value) return "undated";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "undated";
  if (date.getTime() < now.getTime()) return "overdue";
  const difference = Math.round(
    (localDayValue(date) - localDayValue(now)) / 86_400_000,
  );
  if (difference === 0) return "today";
  if (difference === 1) return "tomorrow";
  if (difference <= 7) return "thisWeek";
  return "upcoming";
}

function pendingType(event: AcademicEvent): PendingItemType {
  if (event.type === "assignment") return "assignment";
  if (event.type === "quiz") return "quiz";
  if (event.type === "event") return "event";
  return "activity";
}

export function buildPendingItems(
  events: readonly AcademicEvent[],
  now = new Date(),
): PendingItem[] {
  return events
    .map((event) => {
      const dueAt = event.dueAt ?? event.startAt;
      const completed = event.completed;
      const destination = resolveAcademicDestination({
        url: event.url,
        courseId: event.courseId,
      });
      return {
        id: `event:${event.id}`,
        type: pendingType(event),
        ...(event.courseId ? { courseId: event.courseId } : {}),
        courseName: event.courseName ?? "Campus UCASAL",
        title: event.title,
        dueAt,
        ...(event.endAt ? { closeAt: event.endAt } : {}),
        ...(completed !== undefined ? { completed } : {}),
        overdue:
          completed !== true && groupPendingDate(dueAt, now) === "overdue",
        ...(destination ? { url: destination.href } : {}),
      } satisfies PendingItem;
    })
    .sort((left, right) =>
      (left.dueAt ?? "9999").localeCompare(right.dueAt ?? "9999"),
    );
}

export function visiblePendingItems(
  items: readonly PendingItem[],
  options: { filter: PendingFilter },
): PendingItem[] {
  if (options.filter === "completed") {
    return items.filter((item) => item.completed || item.submitted);
  }
  const active = items.filter((item) => !item.completed && !item.submitted);
  if (options.filter === "assignments") {
    return active.filter((item) => item.type === "assignment");
  }
  if (options.filter === "quizzes") {
    return active.filter((item) => item.type === "quiz");
  }
  if (options.filter === "overdue") {
    return active.filter((item) => item.overdue);
  }
  return active;
}

export function selectDashboardPending(
  items: readonly PendingItem[],
  now = new Date(),
): PendingItem | undefined {
  const active = items.filter((item) => !item.completed && !item.submitted);
  const groups: PendingDateGroup[] = [
    "overdue",
    "today",
    "tomorrow",
    "thisWeek",
    "upcoming",
    "undated",
  ];
  for (const group of groups) {
    const matches = active.filter(
      (item) => groupPendingDate(item.dueAt, now) === group,
    );
    if (!matches.length) continue;
    return matches.sort((left, right) => {
      const comparison = (left.dueAt ?? "9999").localeCompare(
        right.dueAt ?? "9999",
      );
      return group === "overdue" ? -comparison : comparison;
    })[0];
  }
  return undefined;
}
