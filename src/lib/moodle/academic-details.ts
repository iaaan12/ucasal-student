import { getMoodleBaseUrl } from "@/lib/config/server";
import { sanitizeMoodleHtml } from "@/lib/moodle/sanitize-html";
import { resolveMoodleHref } from "@/lib/moodle/links";
import type { MoodleClient } from "@/lib/moodle/client";
import { z } from "zod";
import { getMoodleClient } from "@/lib/moodle/server-client";

const unknownSchema = z.unknown();

export type AcademicAssignment = {
  id: number;
  cmid?: number;
  courseId?: number;
  name: string;
  openAt?: string;
  dueAt?: string;
  cutoffAt?: string;
  description?: string;
  attachmentCount: number;
};

export type AcademicQuiz = {
  id: number;
  cmid?: number;
  courseId?: number;
  name: string;
  openAt?: string;
  closeAt?: string;
  timeLimitSeconds?: number;
  grade?: number;
};

export type AcademicForum = {
  id: number;
  cmid?: number;
  courseId?: number;
  name: string;
  description?: string;
  discussionCount?: number;
};

export type AcademicGradeItem = {
  id: number | string;
  courseId?: number;
  name: string;
  grade?: number;
  gradeMax?: number;
  gradeMin?: number;
  percentage?: number;
  feedback?: string;
};

export type AcademicModuleRecord = {
  id: number;
  courseId?: number;
  cmid?: number;
  name: string;
  type: string;
  description?: string;
  url?: string;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function positiveInteger(value: unknown): number | undefined {
  const number = numberValue(value);
  return number !== undefined && Number.isSafeInteger(number) && number > 0
    ? number
    : undefined;
}

function textValue(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.replace(/\s+/gu, " ").trim();
  return text || undefined;
}

function isoTime(value: unknown): string | undefined {
  const seconds = numberValue(value);
  if (seconds === undefined || seconds <= 0) return undefined;
  const date = new Date(seconds * 1_000);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function courseIdOf(value: Record<string, unknown>): number | undefined {
  const direct = positiveInteger(value.courseid);
  if (direct) return direct;
  const nested = record(value.course);
  return positiveInteger(nested?.id);
}

function listFromResponse(raw: unknown, keys: string[]): unknown[] {
  if (Array.isArray(raw)) return raw;
  const root = record(raw);
  if (!root) return [];
  for (const key of keys) {
    if (Array.isArray(root[key])) return root[key];
  }
  return [];
}

function nestedCourseRecords(raw: unknown, childKey: string): unknown[] {
  const root = record(raw);
  const courses = Array.isArray(root?.courses) ? root.courses : [];
  return courses.flatMap((course) => {
    const courseRecord = record(course);
    const children = Array.isArray(courseRecord?.[childKey])
      ? courseRecord[childKey]
      : [];
    return children.map((child) => ({
      ...(record(child) ?? {}),
      courseid:
        positiveInteger(record(child)?.courseid) ??
        positiveInteger(courseRecord?.id),
    }));
  });
}

function recordsFor(
  raw: unknown,
  keys: string[],
  childKey?: string,
): unknown[] {
  const nested = childKey ? nestedCourseRecords(raw, childKey) : [];
  return nested.length ? nested : listFromResponse(raw, keys);
}

function moduleRecord(
  raw: unknown,
  type: string,
): AcademicModuleRecord | undefined {
  const value = record(raw);
  const id = positiveInteger(value?.id);
  const name = textValue(value?.name);
  if (!id || !name) return undefined;
  const baseUrl = getMoodleBaseUrl();
  const url = textValue(value?.url);
  let safeUrl: string | undefined;
  if (url) {
    safeUrl = resolveMoodleHref(url, { baseUrl });
  }
  const description = textValue(value?.intro ?? value?.description);
  return {
    id,
    ...(positiveInteger(value.cmid)
      ? { cmid: positiveInteger(value.cmid) }
      : {}),
    ...(courseIdOf(value) ? { courseId: courseIdOf(value) } : {}),
    name,
    type,
    ...(description
      ? { description: sanitizeMoodleHtml(description, baseUrl) }
      : {}),
    ...(safeUrl ? { url: safeUrl } : {}),
  };
}

export function normalizeAssignments(raw: unknown): AcademicAssignment[] {
  return recordsFor(raw, ["assignments"], "assignments")
    .map((item) => {
      const value = record(item);
      const id = positiveInteger(value?.id);
      const name = textValue(value?.name);
      if (!id || !name) return undefined;
      const intro = textValue(value?.intro);
      const attachments = Array.isArray(value?.introattachments)
        ? value.introattachments.length
        : 0;
      return {
        id,
        ...(positiveInteger(value.cmid)
          ? { cmid: positiveInteger(value.cmid) }
          : {}),
        ...(courseIdOf(value) ? { courseId: courseIdOf(value) } : {}),
        name,
        ...(isoTime(value.allowsubmissionsfromdate)
          ? { openAt: isoTime(value.allowsubmissionsfromdate) }
          : {}),
        ...(isoTime(value.duedate) ? { dueAt: isoTime(value.duedate) } : {}),
        ...(isoTime(value.cutoffdate)
          ? { cutoffAt: isoTime(value.cutoffdate) }
          : {}),
        ...(intro
          ? { description: sanitizeMoodleHtml(intro, getMoodleBaseUrl()) }
          : {}),
        attachmentCount: attachments,
      } satisfies AcademicAssignment;
    })
    .filter((item): item is AcademicAssignment => item !== undefined);
}

export function normalizeQuizzes(raw: unknown): AcademicQuiz[] {
  return recordsFor(raw, ["quizzes"], "quizzes")
    .map((item) => {
      const value = record(item);
      const id = positiveInteger(value?.id);
      const name = textValue(value?.name);
      if (!id || !name) return undefined;
      return {
        id,
        ...(positiveInteger(value.cmid)
          ? { cmid: positiveInteger(value.cmid) }
          : {}),
        ...(courseIdOf(value) ? { courseId: courseIdOf(value) } : {}),
        name,
        ...(isoTime(value.timeopen) ? { openAt: isoTime(value.timeopen) } : {}),
        ...(isoTime(value.timeclose)
          ? { closeAt: isoTime(value.timeclose) }
          : {}),
        ...(numberValue(value.timelimit) !== undefined
          ? { timeLimitSeconds: numberValue(value.timelimit) }
          : {}),
        ...(numberValue(value.grade) !== undefined
          ? { grade: numberValue(value.grade) }
          : {}),
      } satisfies AcademicQuiz;
    })
    .filter((item): item is AcademicQuiz => item !== undefined);
}

export function normalizeForums(raw: unknown): AcademicForum[] {
  return recordsFor(raw, ["forums"], "forums")
    .map((item) => {
      const value = record(item);
      const id = positiveInteger(value?.id);
      const name = textValue(value?.name);
      if (!id || !name) return undefined;
      const description = textValue(value.intro ?? value.description);
      return {
        id,
        ...(positiveInteger(value.cmid)
          ? { cmid: positiveInteger(value.cmid) }
          : {}),
        ...(courseIdOf(value) ? { courseId: courseIdOf(value) } : {}),
        name,
        ...(description
          ? { description: sanitizeMoodleHtml(description, getMoodleBaseUrl()) }
          : {}),
        ...(numberValue(value.discussionscount) !== undefined
          ? { discussionCount: numberValue(value.discussionscount) }
          : {}),
      } satisfies AcademicForum;
    })
    .filter((item): item is AcademicForum => item !== undefined);
}

export function normalizeGrades(raw: unknown): AcademicGradeItem[] {
  const root = record(raw);
  const groups = Array.isArray(root?.usergrades) ? root.usergrades : [];
  const grouped = groups.flatMap((group) => {
    const groupRecord = record(group);
    const items = Array.isArray(groupRecord?.gradeitems)
      ? groupRecord.gradeitems
      : [];
    return items.map((item) => ({
      ...(record(item) ?? {}),
      courseid:
        positiveInteger(record(item)?.courseid) ??
        positiveInteger(groupRecord?.courseid),
    }));
  });
  const items = grouped.length
    ? grouped
    : listFromResponse(raw, ["gradeitems", "items", "grades"]);
  return items
    .map((item) => {
      const value = record(item);
      const id = value?.id as string | number | undefined;
      const name = textValue(value?.itemname ?? value?.name);
      if ((typeof id !== "string" && typeof id !== "number") || !name)
        return undefined;
      return {
        id,
        ...(courseIdOf(value) ? { courseId: courseIdOf(value) } : {}),
        name,
        ...(numberValue(value.grade) !== undefined
          ? { grade: numberValue(value.grade) }
          : {}),
        ...(numberValue(value.grademax) !== undefined
          ? { gradeMax: numberValue(value.grademax) }
          : {}),
        ...(numberValue(value.grademin) !== undefined
          ? { gradeMin: numberValue(value.grademin) }
          : {}),
        ...(numberValue(value.percentage) !== undefined
          ? { percentage: numberValue(value.percentage) }
          : {}),
        ...(textValue(value.feedback)
          ? { feedback: textValue(value.feedback) }
          : {}),
      } satisfies AcademicGradeItem;
    })
    .filter((item): item is AcademicGradeItem => item !== undefined);
}

export function normalizeModuleRecords(
  raw: unknown,
  type: string,
): AcademicModuleRecord[] {
  return recordsFor(
    raw,
    [type, `${type}s`, "items", "modules"],
    `${type}s`,
  ).flatMap((item) => {
    const normalized = moduleRecord(item, type);
    return normalized ? [normalized] : [];
  });
}

export async function getRawAssignments(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_assign_get_assignments",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawQuizzes(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_quiz_get_quizzes_by_courses",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawForums(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_forum_get_forums_by_courses",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawGrades(
  token: string,
  courseId: number,
  userId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "gradereport_user_get_grade_items",
    { courseid: courseId, userid: userId },
    unknownSchema,
  );
}

export async function getRawGradesTable(
  token: string,
  courseId: number,
  userId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "gradereport_user_get_grades_table",
    { courseid: courseId, userid: userId },
    unknownSchema,
  );
}

export async function getRawPages(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_page_get_pages_by_courses",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawUrls(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_url_get_urls_by_courses",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawResources(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_resource_get_resources_by_courses",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawFolders(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_folder_get_folders_by_courses",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawBooks(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_book_get_books_by_courses",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawLessons(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_lesson_get_lessons_by_courses",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawFeedbacks(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_feedback_get_feedbacks_by_courses",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawChoices(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_choice_get_choices_by_courses",
    { courseids: courseIds },
    unknownSchema,
  );
}

export async function getRawCourseContentItems(
  token: string,
  courseId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "core_course_get_course_content_items",
    { courseid: courseId },
    unknownSchema,
  );
}

export async function getRawCourseModule(
  token: string,
  cmid: number,
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "core_course_get_course_module",
    { cmid },
    unknownSchema,
  );
}

export async function getRawCalendarEvents(
  token: string,
  courseIds: readonly number[],
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "core_calendar_get_calendar_events",
    { events: { courseids: courseIds } },
    unknownSchema,
  );
}

export async function getRawNotificationCount(
  token: string,
  userId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "message_popup_get_unread_popup_notification_count",
    { useridto: userId },
    unknownSchema,
  );
}

export async function getRawQuizAttempts(
  token: string,
  quizId: number,
  userId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_quiz_get_user_attempts",
    {
      quizid: quizId,
      userid: userId,
      status: "finished",
      includepreviews: false,
    },
    unknownSchema,
  );
}

export async function getRawQuizBestGrade(
  token: string,
  quizId: number,
  userId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_quiz_get_user_best_grade",
    { quizid: quizId, userid: userId },
    unknownSchema,
  );
}

export async function getRawForumDiscussions(
  token: string,
  forumId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_forum_get_forum_discussions",
    {
      forumid: forumId,
      page: 0,
      perpage: 20,
      sortorder: -1,
      groupid: 0,
    },
    unknownSchema,
  );
}

export async function getRawForumDiscussionPosts(
  token: string,
  discussionId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<unknown> {
  return client.call(
    token,
    "mod_forum_get_discussion_posts",
    {
      discussionid: discussionId,
      sortby: "timemodified",
      sortdirection: "DESC",
      includeinlineattachments: false,
    },
    unknownSchema,
  );
}
