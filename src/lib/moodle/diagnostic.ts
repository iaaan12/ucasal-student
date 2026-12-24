import type { MoodleClient } from "@/lib/moodle/client";
import {
  getRawAssignments,
  getRawBooks,
  getRawCalendarEvents,
  getRawChoices,
  getRawCourseContentItems,
  getRawCourseModule,
  getRawFeedbacks,
  getRawFolders,
  getRawForumDiscussions,
  getRawForumDiscussionPosts,
  getRawForums,
  getRawGrades,
  getRawGradesTable,
  getRawLessons,
  getRawNotificationCount,
  getRawPages,
  getRawQuizAttempts,
  getRawQuizBestGrade,
  getRawQuizzes,
  getRawResources,
  getRawUrls,
  normalizeAssignments,
  normalizeForums,
  normalizeGrades,
  normalizeModuleRecords,
  normalizeQuizzes,
} from "@/lib/moodle/academic-details";
import { getRawCourseContents } from "@/lib/moodle/course-content";
import { MoodleError } from "@/lib/moodle/errors";
import { traceMoodleResponseShape } from "@/lib/moodle/development-trace";
import {
  type CapabilityCategory,
  type MoodleAuditCourse,
  type MoodleAuditReport,
  type MoodleCapabilityResult,
  type MoodleModuleTypeCount,
} from "@/lib/moodle/capabilities";
import { getRawNotifications } from "@/lib/moodle/notifications";
import { getRawSiteInfo } from "@/lib/moodle/site";
import { getUserCourses } from "@/lib/moodle/courses";
import type { Course } from "@/lib/moodle/types";

export type DiagnosticContext = {
  token: string;
  userId: number;
  userFullName?: string;
  courses: readonly Course[];
  selectedCourseId?: number;
  client?: MoodleClient;
};

type ProbeValue = {
  value: unknown;
  itemCount?: number;
  courseId?: number;
  moduleTypes?: MoodleModuleTypeCount[];
};

type DiagnosticProbe = {
  functionName: string;
  category: CapabilityCategory;
  courseId?: number;
  notTested?: boolean;
  run: () => Promise<ProbeValue>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function itemCount(value: unknown): number | undefined {
  if (Array.isArray(value)) return value.length;
  if (typeof value === "number") return value;
  if (!isRecord(value)) return undefined;
  const preferredKeys = [
    "items",
    "courses",
    "events",
    "notifications",
    "assignments",
    "quizzes",
    "forums",
    "pages",
    "urls",
    "resources",
    "folders",
    "books",
    "lessons",
    "feedbacks",
    "choices",
    "gradeitems",
    "usergrades",
    "attempts",
    "discussions",
    "unreadcount",
    "count",
  ];
  for (const key of preferredKeys) {
    if (Array.isArray(value[key])) return value[key].length;
    if (typeof value[key] === "number") return value[key] as number;
  }
  return undefined;
}

function safeMessage(error: MoodleError): string {
  switch (error.code) {
    case "FUNCTION_NOT_AVAILABLE":
      return "Moodle no expone esta función en el servicio actual.";
    case "PERMISSION_DENIED":
      return "La función existe, pero la cuenta no tiene permiso.";
    case "INVALID_PARAMETER":
      return "Moodle rechazó los parámetros del diagnóstico.";
    case "TIMEOUT":
      return "Moodle no respondió dentro del tiempo configurado.";
    case "NETWORK":
      return "No se pudo conectar con Moodle.";
    case "HTTP":
    case "SERVER_ERROR":
      return "Moodle devolvió un error HTTP.";
    default:
      return "Moodle devolvió una excepción para esta función.";
  }
}

function sanitizeDiagnosticValue(
  value: string | undefined,
): string | undefined {
  if (!value) return undefined;
  return value
    .replace(
      /(?:token|password|cookie|session[_ -]?secret)\s*[:=]\s*[^\s,;]+/giu,
      "$1=[redacted]",
    )
    .slice(0, 180);
}

function logDiagnostic(result: MoodleCapabilityResult): void {
  if (process.env.NODE_ENV !== "development") return;
  console.info(
    "[Moodle Diagnostic]",
    result.functionName,
    result.status.toUpperCase(),
    result.httpStatus ?? 200,
    `${result.durationMs ?? 0}ms`,
    `items=${result.itemCount ?? "?"}`,
  );
}

export function classifyDiagnosticError(
  error: unknown,
): MoodleCapabilityResult["status"] {
  if (!(error instanceof MoodleError)) return "error";
  if (error.code === "FUNCTION_NOT_AVAILABLE") return "unsupported";
  if (error.code === "PERMISSION_DENIED") return "forbidden";
  return "error";
}

function notTestedProbe(
  functionName: string,
  category: CapabilityCategory,
  courseId?: number,
): MoodleCapabilityResult {
  return {
    functionName,
    category,
    status: "not_tested",
    ...(courseId ? { courseId } : {}),
    message: "Faltan cursos o un módulo elegible para probar esta función.",
  };
}

export async function runDiagnosticProbe(
  probe: DiagnosticProbe,
): Promise<MoodleCapabilityResult> {
  if (probe.notTested) {
    const result = notTestedProbe(
      probe.functionName,
      probe.category,
      probe.courseId,
    );
    logDiagnostic(result);
    return result;
  }
  const startedAt = Date.now();
  try {
    const result = await probe.run();
    const count = result.itemCount ?? itemCount(result.value);
    const probeResult: MoodleCapabilityResult = {
      functionName: probe.functionName,
      category: probe.category,
      status: count === 0 ? "empty" : "supported",
      durationMs: Date.now() - startedAt,
      ...(count !== undefined ? { itemCount: count } : {}),
      ...(probe.courseId ? { courseId: probe.courseId } : {}),
    };
    logDiagnostic(probeResult);
    return probeResult;
  } catch (error) {
    if (error instanceof MoodleError && error.code === "INVALID_TOKEN") {
      throw error;
    }
    const diagnosticError =
      error instanceof MoodleError ? error : new MoodleError("UNKNOWN");
    const result: MoodleCapabilityResult = {
      functionName: probe.functionName,
      category: probe.category,
      status: classifyDiagnosticError(diagnosticError),
      durationMs: Date.now() - startedAt,
      ...(probe.courseId ? { courseId: probe.courseId } : {}),
      ...(sanitizeDiagnosticValue(diagnosticError.moodleCode)
        ? {
            moodleErrorCode: sanitizeDiagnosticValue(
              diagnosticError.moodleCode,
            ),
          }
        : {}),
      ...(sanitizeDiagnosticValue(diagnosticError.moodleException)
        ? {
            exception: sanitizeDiagnosticValue(diagnosticError.moodleException),
          }
        : {}),
      httpStatus: diagnosticError.status ?? 200,
      message: safeMessage(diagnosticError),
    };
    logDiagnostic(result);
    return result;
  }
}

function courseIds(context: DiagnosticContext): number[] {
  const courses = context.selectedCourseId
    ? context.courses.filter((course) => course.id === context.selectedCourseId)
    : context.courses;
  return courses.map((course) => course.id);
}

function courseSections(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (isRecord(raw) && Array.isArray(raw.sections)) return raw.sections;
  return [];
}

export function summarizeModuleTypes(
  rawByCourse: unknown[],
): MoodleModuleTypeCount[] {
  const counts = new Map<string, { count: number; names: Set<string> }>();
  rawByCourse.forEach((raw) => {
    const sections = courseSections(raw);
    sections.forEach((section) => {
      if (!isRecord(section) || !Array.isArray(section.modules)) return;
      section.modules.forEach((moduleEntry) => {
        if (!isRecord(moduleEntry)) return;
        const type =
          typeof moduleEntry.modname === "string" && moduleEntry.modname.trim()
            ? moduleEntry.modname.trim()
            : "unknown";
        const entry = counts.get(type) ?? {
          count: 0,
          names: new Set<string>(),
        };
        entry.count += 1;
        if (typeof moduleEntry.name === "string" && moduleEntry.name.trim()) {
          entry.names.add(moduleEntry.name.trim());
        }
        counts.set(type, entry);
      });
    });
  });
  return Array.from(counts.entries())
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([type, value]) => ({
      type,
      count: value.count,
      ...(type === "unknown" ||
      !type.match(
        /^(resource|page|url|folder|label|assign|quiz|forum|book|choice|feedback|lesson|h5pactivity)$/u,
      )
        ? { names: Array.from(value.names).slice(0, 20) }
        : {}),
    }));
}

function firstModuleId(rawByCourse: unknown[]): number | undefined {
  for (const raw of rawByCourse) {
    for (const section of courseSections(raw)) {
      if (!isRecord(section) || !Array.isArray(section.modules)) continue;
      const moduleEntry = section.modules.find(
        (candidate) => isRecord(candidate) && typeof candidate.id === "number",
      );
      if (isRecord(moduleEntry) && typeof moduleEntry.id === "number")
        return moduleEntry.id;
    }
  }
  return undefined;
}

function firstNumericId(value: unknown): number | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const id = firstNumericId(item);
      if (id) return id;
    }
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  if (typeof value.id === "number" && value.id > 0) return value.id;
  for (const child of Object.values(value)) {
    const id = firstNumericId(child);
    if (id) return id;
  }
  return undefined;
}

async function runRawCourseContents(
  context: DiagnosticContext,
  ids: readonly number[],
): Promise<{ raw: unknown[]; errors: unknown[] }> {
  const settled = await Promise.allSettled(
    ids.map((courseId) =>
      getRawCourseContents(context.token, courseId, context.client),
    ),
  );
  const raw: unknown[] = [];
  const errors: unknown[] = [];
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") {
      raw.push(result.value);
      traceMoodleResponseShape(
        ids[index],
        "audit.core_course_get_contents",
        result.value,
      );
    } else errors.push(result.reason);
  });
  const invalidToken = errors.find(
    (error) => error instanceof MoodleError && error.code === "INVALID_TOKEN",
  );
  if (invalidToken) throw invalidToken;
  return { raw, errors };
}

async function probeGrades(
  context: DiagnosticContext,
  ids: readonly number[],
): Promise<ProbeValue> {
  const errors: unknown[] = [];
  let successfulEmpty = false;
  for (const courseId of ids) {
    try {
      const raw = await getRawGrades(
        context.token,
        courseId,
        context.userId,
        context.client,
      );
      const normalized = normalizeGrades(raw);
      if (normalized.length)
        return { value: normalized, itemCount: normalized.length, courseId };
      successfulEmpty = true;
    } catch (error) {
      if (error instanceof MoodleError && error.code === "INVALID_TOKEN")
        throw error;
      errors.push(error);
    }
  }
  if (successfulEmpty) return { value: [], itemCount: 0 };

  for (const courseId of ids) {
    try {
      const raw = await getRawGradesTable(
        context.token,
        courseId,
        context.userId,
        context.client,
      );
      const normalized = normalizeGrades(raw);
      if (normalized.length)
        return { value: normalized, itemCount: normalized.length, courseId };
      successfulEmpty = true;
    } catch (error) {
      if (error instanceof MoodleError && error.code === "INVALID_TOKEN")
        throw error;
      errors.push(error);
    }
  }
  if (successfulEmpty) return { value: [], itemCount: 0 };
  throw errors[0] ?? new MoodleError("UNKNOWN");
}

function probeBatch(
  context: DiagnosticContext,
  functionName: string,
  run: () => Promise<unknown>,
  normalize: (raw: unknown) => unknown[],
  category: CapabilityCategory = "academic",
): DiagnosticProbe {
  return {
    functionName,
    category,
    ...(courseIds(context).length === 0 ? { notTested: true } : {}),
    run: async () => {
      const raw = await run();
      const traceCourseId = context.selectedCourseId ?? courseIds(context)[0];
      if (traceCourseId) {
        traceMoodleResponseShape(traceCourseId, `audit.${functionName}`, raw);
      }
      const normalized = normalize(raw);
      return { value: normalized, itemCount: normalized.length };
    },
  };
}

export function buildDiagnosticProbes(
  context: DiagnosticContext,
  rawContents: unknown[],
  siteInfo: unknown,
): DiagnosticProbe[] {
  const ids = courseIds(context);
  const firstCourseId = ids[0];
  const cmid = firstModuleId(rawContents);
  const firstQuizId = firstActivityInstanceId(rawContents, "quiz");
  const firstForumId = firstActivityInstanceId(rawContents, "forum");
  const probes: DiagnosticProbe[] = [
    {
      functionName: "core_webservice_get_site_info",
      category: "core",
      run: async () => ({ value: siteInfo, itemCount: 1 }),
    },
    {
      functionName: "core_enrol_get_users_courses",
      category: "core",
      run: async () => {
        const courses = await getUserCourses(
          context.token,
          context.userId,
          context.client,
        );
        return { value: courses, itemCount: courses.length };
      },
    },
    firstCourseId
      ? {
          functionName: "core_course_get_contents",
          category: "core",
          courseId: firstCourseId,
          run: async () => ({
            value: rawContents[0],
            itemCount: rawContents
              .flatMap((raw) => courseSections(raw))
              .reduce<number>(
                (total, section) =>
                  total +
                  (isRecord(section) && Array.isArray(section.modules)
                    ? section.modules.length
                    : 0),
                0,
              ),
          }),
        }
      : {
          functionName: "core_course_get_contents",
          category: "core",
          notTested: true,
          run: async () => ({ value: [], itemCount: 0 }),
        },
  ];

  function firstActivityInstanceId(
    rawValues: unknown[],
    type: string,
  ): number | undefined {
    for (const raw of rawValues) {
      for (const section of courseSections(raw)) {
        if (!isRecord(section) || !Array.isArray(section.modules)) continue;
        for (const candidate of section.modules) {
          if (!isRecord(candidate) || candidate.modname !== type) continue;
          if (
            typeof candidate.instance === "number" &&
            candidate.instance > 0
          ) {
            return candidate.instance;
          }
        }
      }
    }
    return undefined;
  }

  const candidates: Array<
    [string, () => Promise<unknown>, (raw: unknown) => unknown[]]
  > = [
    [
      "mod_assign_get_assignments",
      () => getRawAssignments(context.token, ids, context.client),
      normalizeAssignments,
    ],
    [
      "mod_quiz_get_quizzes_by_courses",
      () => getRawQuizzes(context.token, ids, context.client),
      normalizeQuizzes,
    ],
    [
      "mod_forum_get_forums_by_courses",
      () => getRawForums(context.token, ids, context.client),
      normalizeForums,
    ],
    [
      "mod_page_get_pages_by_courses",
      () => getRawPages(context.token, ids, context.client),
      (raw) => normalizeModuleRecords(raw, "page"),
    ],
    [
      "mod_url_get_urls_by_courses",
      () => getRawUrls(context.token, ids, context.client),
      (raw) => normalizeModuleRecords(raw, "url"),
    ],
    [
      "mod_resource_get_resources_by_courses",
      () => getRawResources(context.token, ids, context.client),
      (raw) => normalizeModuleRecords(raw, "resource"),
    ],
    [
      "mod_folder_get_folders_by_courses",
      () => getRawFolders(context.token, ids, context.client),
      (raw) => normalizeModuleRecords(raw, "folder"),
    ],
    [
      "mod_book_get_books_by_courses",
      () => getRawBooks(context.token, ids, context.client),
      (raw) => normalizeModuleRecords(raw, "book"),
    ],
    [
      "mod_lesson_get_lessons_by_courses",
      () => getRawLessons(context.token, ids, context.client),
      (raw) => normalizeModuleRecords(raw, "lesson"),
    ],
    [
      "mod_feedback_get_feedbacks_by_courses",
      () => getRawFeedbacks(context.token, ids, context.client),
      (raw) => normalizeModuleRecords(raw, "feedback"),
    ],
    [
      "mod_choice_get_choices_by_courses",
      () => getRawChoices(context.token, ids, context.client),
      (raw) => normalizeModuleRecords(raw, "choice"),
    ],
  ];
  candidates.forEach(([functionName, run, normalize]) => {
    const category = /mod_(assign|quiz|forum)_/u.test(functionName)
      ? "academic"
      : "modules";
    probes.push(probeBatch(context, functionName, run, normalize, category));
  });

  if (firstCourseId) {
    probes.push({
      functionName: "core_course_get_course_content_items",
      category: "core",
      courseId: firstCourseId,
      run: async () => {
        const value = await getRawCourseContentItems(
          context.token,
          firstCourseId,
          context.client,
        );
        return { value, itemCount: itemCount(value) };
      },
    });
  } else {
    probes.push({
      functionName: "core_course_get_course_content_items",
      category: "core",
      notTested: true,
      run: async () => ({ value: [], itemCount: 0 }),
    });
  }
  if (cmid) {
    probes.push({
      functionName: "core_course_get_course_module",
      category: "core",
      courseId: firstCourseId,
      run: async () => {
        const value = await getRawCourseModule(
          context.token,
          cmid,
          context.client,
        );
        return { value, itemCount: 1 };
      },
    });
  } else {
    probes.push({
      functionName: "core_course_get_course_module",
      category: "core",
      courseId: firstCourseId,
      notTested: true,
      run: async () => ({ value: undefined }),
    });
  }

  if (ids.length) {
    probes.push({
      functionName:
        "gradereport_user_get_grade_items (+ gradereport_user_get_grades_table fallback)",
      category: "academic",
      run: async () => probeGrades(context, ids),
    });
    probes.push({
      functionName: "core_calendar_get_calendar_events",
      category: "academic",
      run: async () => {
        const value = await getRawCalendarEvents(
          context.token,
          ids,
          context.client,
        );
        return { value, itemCount: itemCount(value) };
      },
    });
    probes.push({
      functionName: "message_popup_get_popup_notifications",
      category: "academic",
      run: async () => {
        const value = await getRawNotifications(
          context.token,
          context.userId,
          context.client,
        );
        return { value, itemCount: itemCount(value) };
      },
    });
    probes.push({
      functionName: "message_popup_get_unread_popup_notification_count",
      category: "academic",
      run: async () => {
        const value = await getRawNotificationCount(
          context.token,
          context.userId,
          context.client,
        );
        return {
          value,
          itemCount: typeof value === "number" ? value : itemCount(value),
        };
      },
    });
  }
  if (firstQuizId) {
    probes.push({
      functionName: "mod_quiz_get_user_attempts",
      category: "read",
      run: async () => {
        const value = await getRawQuizAttempts(
          context.token,
          firstQuizId,
          context.userId,
          context.client,
        );
        return { value, itemCount: itemCount(value) };
      },
    });
    probes.push({
      functionName: "mod_quiz_get_user_best_grade",
      category: "read",
      run: async () => {
        const value = await getRawQuizBestGrade(
          context.token,
          firstQuizId,
          context.userId,
          context.client,
        );
        return {
          value,
          itemCount: itemCount(value) ?? (value === null ? 0 : 1),
        };
      },
    });
  } else {
    probes.push({
      functionName: "mod_quiz_get_user_attempts",
      category: "read",
      notTested: true,
      run: async () => ({ value: undefined }),
    });
    probes.push({
      functionName: "mod_quiz_get_user_best_grade",
      category: "read",
      notTested: true,
      run: async () => ({ value: undefined }),
    });
  }
  if (firstForumId) {
    probes.push({
      functionName: "mod_forum_get_forum_discussions",
      category: "read",
      run: async () => {
        const value = await getRawForumDiscussions(
          context.token,
          firstForumId,
          context.client,
        );
        return { value, itemCount: itemCount(value) };
      },
    });
    probes.push({
      functionName: "mod_forum_get_discussion_posts",
      category: "read",
      run: async () => {
        const discussions = await getRawForumDiscussions(
          context.token,
          firstForumId,
          context.client,
        );
        const discussionId = firstNumericId(discussions);
        if (!discussionId) return { value: [], itemCount: 0 };
        const value = await getRawForumDiscussionPosts(
          context.token,
          discussionId,
          context.client,
        );
        return { value, itemCount: itemCount(value) };
      },
    });
  } else {
    probes.push({
      functionName: "mod_forum_get_forum_discussions",
      category: "read",
      notTested: true,
      run: async () => ({ value: undefined }),
    });
    probes.push({
      functionName: "mod_forum_get_discussion_posts",
      category: "read",
      notTested: true,
      run: async () => ({ value: undefined }),
    });
  }
  return probes;
}

export async function runMoodleCapabilityAudit(
  context: DiagnosticContext,
): Promise<MoodleAuditReport> {
  const ids = courseIds(context);
  const selectedCourses = context.selectedCourseId
    ? context.courses.filter((course) => course.id === context.selectedCourseId)
    : context.courses;
  const [siteInfoResult, contentsResult] = await Promise.allSettled([
    getRawSiteInfo(context.token, context.client),
    runRawCourseContents(context, ids),
  ]);
  if (
    siteInfoResult.status === "rejected" &&
    siteInfoResult.reason instanceof MoodleError &&
    siteInfoResult.reason.code === "INVALID_TOKEN"
  ) {
    throw siteInfoResult.reason;
  }
  if (contentsResult.status === "rejected") throw contentsResult.reason;
  const siteInfo =
    siteInfoResult.status === "fulfilled" ? siteInfoResult.value : {};
  const rawContents = contentsResult.value.raw;
  const probes = buildDiagnosticProbes(context, rawContents, siteInfo);
  const settled = await Promise.allSettled(
    probes.map((probe) => runDiagnosticProbe(probe)),
  );
  const invalidToken = settled.find(
    (result) =>
      result.status === "rejected" &&
      result.reason instanceof MoodleError &&
      result.reason.code === "INVALID_TOKEN",
  );
  if (invalidToken?.status === "rejected") throw invalidToken.reason;
  const results = settled.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  if (siteInfoResult.status === "rejected") {
    const siteIndex = results.findIndex(
      (result) => result.functionName === "core_webservice_get_site_info",
    );
    const siteError = siteInfoResult.reason;
    if (siteIndex >= 0) {
      const diagnosticSiteError =
        siteError instanceof MoodleError
          ? siteError
          : new MoodleError("UNKNOWN");
      results[siteIndex] = {
        ...results[siteIndex],
        status: classifyDiagnosticError(diagnosticSiteError),
        moodleErrorCode:
          sanitizeDiagnosticValue(diagnosticSiteError.moodleCode) ??
          diagnosticSiteError.code,
        ...(sanitizeDiagnosticValue(diagnosticSiteError.moodleException)
          ? {
              exception: sanitizeDiagnosticValue(
                diagnosticSiteError.moodleException,
              ),
            }
          : {}),
        message: safeMessage(diagnosticSiteError),
      };
    }
  }
  if (contentsResult.value.errors.length && ids.length) {
    const firstError = contentsResult.value.errors[0];
    const diagnosticContentError =
      firstError instanceof MoodleError
        ? firstError
        : new MoodleError("UNKNOWN");
    const contentsIndex = results.findIndex(
      (result) => result.functionName === "core_course_get_contents",
    );
    if (
      contentsIndex >= 0 &&
      rawContents.length > 0 &&
      (results[contentsIndex].status === "supported" ||
        results[contentsIndex].status === "empty")
    ) {
      results[contentsIndex] = {
        ...results[contentsIndex],
        message:
          "Contenido disponible en algunos cursos; otros devolvieron error.",
      };
    } else if (contentsIndex >= 0) {
      results[contentsIndex] = {
        ...results[contentsIndex],
        status: classifyDiagnosticError(diagnosticContentError),
        moodleErrorCode:
          sanitizeDiagnosticValue(diagnosticContentError.moodleCode) ??
          diagnosticContentError.code,
        ...(sanitizeDiagnosticValue(diagnosticContentError.moodleException)
          ? {
              exception: sanitizeDiagnosticValue(
                diagnosticContentError.moodleException,
              ),
            }
          : {}),
        message: safeMessage(diagnosticContentError),
      };
    }
  }
  const moduleTypes = summarizeModuleTypes(rawContents);
  const hasSupported = results.some(
    (result) => result.status === "supported" || result.status === "empty",
  );
  const hasErrors = results.some(
    (result) =>
      result.status === "error" ||
      result.status === "forbidden" ||
      result.status === "unsupported",
  );
  const site = isRecord(siteInfo) ? siteInfo : {};
  const courses: MoodleAuditCourse[] = selectedCourses.map((course) => ({
    id: course.id,
    name: course.name,
    shortName: course.shortName,
  }));
  return {
    generatedAt: new Date().toISOString(),
    user: { id: context.userId, fullName: context.userFullName ?? "" },
    site: {
      ...(typeof site.version === "string" ? { version: site.version } : {}),
      ...(typeof site.release === "string" ? { release: site.release } : {}),
    },
    courses,
    ...(context.selectedCourseId
      ? { selectedCourseId: context.selectedCourseId }
      : {}),
    results,
    moduleTypes,
    overallStatus:
      hasSupported && hasErrors
        ? "partial_success"
        : hasSupported
          ? "success"
          : "error",
  };
}
