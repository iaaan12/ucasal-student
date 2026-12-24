import { getCourseAcademicData } from "@/lib/moodle/course-academic";
import {
  inspectCourseContents,
  type CourseContentFallbackModule,
} from "@/lib/moodle/course-content";
import { MoodleError } from "@/lib/moodle/errors";
import type { Course, CourseSection } from "@/lib/moodle/types";
import { resolveModuleAction } from "@/lib/moodle/module-actions";

export type CourseQaStatus = "ok" | "partial_expected" | "partial" | "failed";

export type CourseQaResult = {
  courseId: number;
  courseName: string;
  status: CourseQaStatus;
  expectedFallbacks: number;
  unknownModules: number;
  fallbackModules: CourseContentFallbackModule[];
  content: boolean;
  sections: number;
  modules: number;
  files: number;
  assignments: number;
  quizzes: number;
  forums: number;
  moduleTypes: Record<string, number>;
  enrichmentFailures: number;
  actionCoverage: Record<string, { total: number; actionable: number }>;
  deadActionableModules: Array<{
    moduleId: number;
    name: string;
    type: string;
  }>;
  errorCode?: string;
};

type QaEnrichmentCounts = {
  assignments: number;
  quizzes: number;
  forums: number;
  enrichmentFailures: number;
};

export type CourseQaReport = {
  generatedAt: string;
  total: number;
  ok: number;
  partial: number;
  failed: number;
  partialExpected: number;
  courses: CourseQaResult[];
};

export function summarizeCourseQa(
  course: { id: number; name: string },
  sections: CourseSection[] | null,
  enrichment: QaEnrichmentCounts | null,
  errorCode?: string,
  fallbackModules: CourseContentFallbackModule[] = [],
): CourseQaResult {
  if (!sections) {
    return {
      courseId: course.id,
      courseName: course.name,
      status: "failed",
      expectedFallbacks: 0,
      unknownModules: 0,
      fallbackModules: [],
      content: false,
      sections: 0,
      modules: 0,
      files: 0,
      assignments: 0,
      quizzes: 0,
      forums: 0,
      moduleTypes: {},
      enrichmentFailures: 0,
      actionCoverage: {},
      deadActionableModules: [],
      ...(errorCode ? { errorCode } : {}),
    };
  }

  const modules = sections.flatMap((section) => section.modules);
  const moduleTypes = modules.reduce<Record<string, number>>(
    (counts, module) => {
      counts[module.type] = (counts[module.type] ?? 0) + 1;
      return counts;
    },
    {},
  );
  const enrichmentFailures = enrichment?.enrichmentFailures ?? 1;
  const actionCoverage: Record<string, { total: number; actionable: number }> =
    {};
  const deadActionableModules: Array<{
    moduleId: number;
    name: string;
    type: string;
  }> = [];
  modules.forEach((module) => {
    if (module.type === "label") return;
    const key = module.sourceModName ?? module.type;
    const entry = actionCoverage[key] ?? { total: 0, actionable: 0 };
    entry.total += 1;
    if (resolveModuleAction(module, { courseId: course.id }).kind !== "none") {
      entry.actionable += 1;
    } else {
      deadActionableModules.push({
        moduleId: module.id,
        name: module.name,
        type: key,
      });
    }
    actionCoverage[key] = entry;
  });
  const expectedFallbacks = modules.filter((module) => {
    if (module.type === "external") return true;
    if (module.type !== "unknown") return false;
    return resolveModuleAction(module, { courseId: course.id }).kind !== "none";
  }).length;
  const unknownModules = modules.filter(
    (module) => module.type === "unknown",
  ).length;
  const hasUnexpectedPartial =
    deadActionableModules.some((module) => module.type !== "external") ||
    enrichmentFailures > 0;
  const status: CourseQaStatus = hasUnexpectedPartial
    ? "partial"
    : expectedFallbacks > 0
      ? "partial_expected"
      : "ok";

  return {
    courseId: course.id,
    courseName: course.name,
    status,
    expectedFallbacks,
    unknownModules,
    fallbackModules,
    content: true,
    sections: sections.length,
    modules: modules.length,
    files: modules.reduce((total, module) => total + module.contents.length, 0),
    assignments: enrichment?.assignments ?? 0,
    quizzes: enrichment?.quizzes ?? 0,
    forums: enrichment?.forums ?? 0,
    moduleTypes,
    enrichmentFailures,
    actionCoverage,
    deadActionableModules,
  };
}

async function inspectCourse(
  token: string,
  userId: number,
  course: Course,
): Promise<CourseQaResult> {
  try {
    const inspection = await inspectCourseContents(token, course.id);
    const sections = inspection.sections;
    const academic = await getCourseAcademicData(token, course.id, userId);
    const enrichmentFailures = academic.capabilities.filter(
      (capability) =>
        !capability.functionName.startsWith("gradereport_") &&
        ["error", "forbidden"].includes(capability.status),
    ).length;
    return summarizeCourseQa(
      course,
      sections,
      {
        assignments: academic.assignments.length,
        quizzes: academic.quizzes.length,
        forums: academic.forums.length,
        enrichmentFailures,
      },
      undefined,
      inspection.fallbackModules,
    );
  } catch (error) {
    if (error instanceof MoodleError && error.code === "INVALID_TOKEN") {
      throw error;
    }
    return summarizeCourseQa(
      course,
      null,
      null,
      error instanceof MoodleError ? error.code : "UNKNOWN",
    );
  }
}

export async function runCourseQaAudit(
  token: string,
  userId: number,
  courses: Course[],
): Promise<CourseQaReport> {
  const results: CourseQaResult[] = [];
  const queue = [...courses];
  const workers = Array.from(
    { length: Math.min(2, queue.length) },
    async () => {
      while (queue.length) {
        const course = queue.shift();
        if (course) results.push(await inspectCourse(token, userId, course));
      }
    },
  );
  await Promise.all(workers);
  results.sort((left, right) =>
    left.courseName.localeCompare(right.courseName, "es-AR"),
  );
  return {
    generatedAt: new Date().toISOString(),
    total: results.length,
    ok: results.filter((result) => result.status === "ok").length,
    partial: results.filter((result) => result.status === "partial").length,
    failed: results.filter((result) => result.status === "failed").length,
    partialExpected: results.filter(
      (result) => result.status === "partial_expected",
    ).length,
    courses: results,
  };
}
