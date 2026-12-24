import type {
  AcademicAssignment,
  AcademicForum,
  AcademicModuleRecord,
  AcademicQuiz,
} from "@/lib/moodle/academic-details";
import type { MoodleCapabilityResult } from "@/lib/moodle/capabilities";
import type { CourseModule, CourseSection } from "@/lib/moodle/types";

export type CourseModuleEnrichmentInput = {
  courseContents: CourseSection[];
  assignments?: AcademicAssignment[];
  quizzes?: AcademicQuiz[];
  forums?: AcademicForum[];
  moduleRecords?: AcademicModuleRecord[];
  capabilities?: MoodleCapabilityResult[];
};

function sourceNames(
  capabilities: MoodleCapabilityResult[] | undefined,
): string[] {
  return (capabilities ?? [])
    .filter(
      (capability) =>
        capability.status === "supported" || capability.status === "empty",
    )
    .map((capability) => capability.functionName);
}

function enrichModule(
  module: CourseModule,
  input: CourseModuleEnrichmentInput,
): CourseModule {
  const instanceId = module.instanceId;
  const assignment = input.assignments?.find((item) => item.id === instanceId);
  const quiz = input.quizzes?.find((item) => item.id === instanceId);
  const record = input.moduleRecords?.find(
    (item) => item.id === instanceId && item.type === module.type,
  );
  const capabilityPrefix =
    module.type === "assign"
      ? "mod_assign_get_assignments"
      : module.type === "quiz"
        ? "mod_quiz_get_quizzes_by_courses"
        : module.type === "forum"
          ? "mod_forum_get_forums_by_courses"
          : module.type === "unknown"
            ? undefined
            : `mod_${module.type}_get_${module.type}s_by_courses`;
  const capabilities = capabilityPrefix
    ? sourceNames(input.capabilities).filter(
        (name) => name === capabilityPrefix,
      )
    : [];

  return {
    ...module,
    ...(assignment?.openAt ? { openAt: assignment.openAt } : {}),
    ...(assignment?.dueAt ? { dueAt: assignment.dueAt } : {}),
    ...(quiz?.openAt ? { openAt: quiz.openAt } : {}),
    ...(quiz?.closeAt ? { closeAt: quiz.closeAt } : {}),
    ...(quiz?.grade !== undefined ? { grade: quiz.grade } : {}),
    ...(record?.description && !module.description
      ? { description: record.description }
      : {}),
    sourceCapabilities: capabilities.length
      ? capabilities
      : ["core_course_get_contents"],
  };
}

export function enrichCourseModules(
  input: CourseModuleEnrichmentInput,
): CourseSection[] {
  return input.courseContents.map((section) => ({
    ...section,
    modules: section.modules.map((module) => enrichModule(module, input)),
  }));
}
