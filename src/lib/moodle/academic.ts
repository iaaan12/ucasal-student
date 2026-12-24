import { sanitizeMoodleHtml } from "@/lib/moodle/sanitize-html";
import { resolveMoodleHref } from "@/lib/moodle/links";
import {
  moodleCalendarResponseSchema,
  moodleNotificationsResponseSchema,
} from "@/lib/moodle/schemas";
import type {
  AcademicEvent,
  AcademicEventType,
  AcademicNotification,
} from "@/lib/moodle/types";

export const ACADEMIC_TIME_ZONE = "America/Argentina/Salta";

type DateGroup = "overdue" | "today" | "tomorrow" | "thisWeek" | "upcoming";

function nonEmpty(value: string | undefined): string | undefined {
  const normalized = value?.replace(/\s+/gu, " ").trim();
  return normalized || undefined;
}

function isoTimestamp(value: number | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const date = new Date(value * 1_000);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function safeAcademicUrl(
  value: string | undefined,
  baseUrl: string,
): string | undefined {
  return resolveMoodleHref(value, { baseUrl });
}

function eventType(raw: {
  modulename?: string;
  eventtype?: string;
  component?: string;
}): AcademicEventType {
  const moduleName = raw.modulename?.toLowerCase();
  const eventName = raw.eventtype?.toLowerCase() ?? "";
  if (moduleName === "assign") return "assignment";
  if (moduleName === "quiz") return "quiz";
  if (eventName.includes("exam")) return "exam";
  if (eventName.includes("course")) return "course";
  if (raw.component === "core") return "event";
  return "other";
}

export function normalizeCalendarEvents(
  raw: unknown,
  baseUrl: string,
): AcademicEvent[] {
  const parsed = moodleCalendarResponseSchema.parse(raw);
  const events = Array.isArray(parsed) ? parsed : (parsed.events ?? []);

  return events
    .flatMap((event) => {
      const title = nonEmpty(event.name);
      const startAt = isoTimestamp(event.timestart);
      if (!title || !startAt) {
        return [];
      }

      const endAt =
        event.timeduration && event.timeduration > 0
          ? isoTimestamp((event.timestart ?? 0) + event.timeduration)
          : undefined;
      const description = event.description
        ? sanitizeMoodleHtml(event.description, baseUrl)
        : undefined;
      const courseId = event.courseid ?? event.course?.id;
      const courseName = nonEmpty(event.course?.fullname);
      const url = safeAcademicUrl(event.viewurl ?? event.url, baseUrl);
      const id = String(event.id);

      return [
        {
          id,
          ...(typeof event.id === "number" ? { moodleId: event.id } : {}),
          ...(courseId ? { courseId } : {}),
          ...(courseName ? { courseName } : {}),
          title,
          ...(description ? { description } : {}),
          type: eventType(event),
          startAt,
          ...(endAt ? { endAt } : {}),
          ...(event.eventtype?.toLowerCase().includes("due")
            ? { dueAt: startAt }
            : {}),
          ...(url ? { url } : {}),
          ...(event.completed !== undefined
            ? { completed: event.completed }
            : {}),
        },
      ];
    })
    .sort((left, right) => left.startAt.localeCompare(right.startAt));
}

export function normalizeNotifications(
  raw: unknown,
  baseUrl: string,
): AcademicNotification[] {
  const parsed = moodleNotificationsResponseSchema.parse(raw);
  const notifications = Array.isArray(parsed)
    ? parsed
    : (parsed.notifications ?? []);

  return notifications
    .flatMap((notification) => {
      const title = nonEmpty(
        notification.subject ??
          notification.shortenedsubject ??
          notification.contexturlname,
      );
      const createdAt = isoTimestamp(notification.timecreated);
      if (!title || !createdAt) {
        return [];
      }

      const message = notification.fullmessagehtml
        ? sanitizeMoodleHtml(notification.fullmessagehtml, baseUrl)
        : nonEmpty(notification.fullmessage ?? notification.smallmessage);
      const url = safeAcademicUrl(notification.contexturl, baseUrl);
      const courseId = notification.courseid ?? notification.course?.id;
      const courseName = nonEmpty(
        notification.coursename ?? notification.course?.fullname,
      );

      return [
        {
          id: String(notification.id),
          title,
          ...(message ? { message } : {}),
          createdAt,
          read: Boolean(notification.timeread),
          ...(courseId ? { courseId } : {}),
          ...(courseName ? { courseName } : {}),
          ...(url ? { url } : {}),
          ...(nonEmpty(notification.component)
            ? { component: nonEmpty(notification.component) }
            : {}),
          readOnMoodle: Boolean(notification.timeread),
        },
      ];
    })
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

function localDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ACADEMIC_TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  return {
    year: Number(parts.find((part) => part.type === "year")?.value),
    month: Number(parts.find((part) => part.type === "month")?.value),
    day: Number(parts.find((part) => part.type === "day")?.value),
  };
}

function dateKey(date: Date): number {
  const parts = localDateParts(date);
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

export function groupAcademicDate(
  value: string | Date,
  now = new Date(),
): DateGroup {
  const date = value instanceof Date ? value : new Date(value);
  const difference = Math.round((dateKey(date) - dateKey(now)) / 86_400_000);
  if (difference < 0) return "overdue";
  if (difference === 0) return "today";
  if (difference === 1) return "tomorrow";
  if (difference <= 7) return "thisWeek";
  return "upcoming";
}
