import type { MoodleCapabilityResult } from "@/lib/moodle/capabilities";

export type CourseAcademicTab = "assignments" | "quizzes" | "forums" | "grades";

type CourseTabInput = {
  assignmentsCount: number;
  quizzesCount: number;
  forumsCount: number;
  gradesCount: number;
  capabilities: MoodleCapabilityResult[];
};

function available(
  capabilities: MoodleCapabilityResult[],
  prefix: string,
): boolean {
  const result = capabilities.find((capability) =>
    capability.functionName.startsWith(prefix),
  );
  return Boolean(result && result.status !== "not_tested");
}

export function getCourseAcademicTabs(
  input: CourseTabInput,
): Array<readonly [CourseAcademicTab, string]> {
  return [
    ...(input.assignmentsCount ||
    available(input.capabilities, "mod_assign_get_assignments")
      ? [["assignments", "Tareas"] as const]
      : []),
    ...(input.quizzesCount ||
    available(input.capabilities, "mod_quiz_get_quizzes_by_courses")
      ? [["quizzes", "Evaluaciones"] as const]
      : []),
    ...(input.forumsCount ||
    available(input.capabilities, "mod_forum_get_forums_by_courses")
      ? [["forums", "Foros"] as const]
      : []),
    ...(input.gradesCount ||
    available(input.capabilities, "gradereport_user_get_grade_items")
      ? [["grades", "Notas"] as const]
      : []),
  ];
}
