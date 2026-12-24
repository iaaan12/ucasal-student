import type { MoodleClient } from "@/lib/moodle/client";
import {
  getRawAssignments,
  getRawBooks,
  getRawChoices,
  getRawFeedbacks,
  getRawFolders,
  getRawForums,
  getRawGrades,
  getRawGradesTable,
  getRawLessons,
  getRawPages,
  getRawQuizzes,
  getRawResources,
  getRawUrls,
  normalizeAssignments,
  normalizeForums,
  normalizeGrades,
  normalizeModuleRecords,
  normalizeQuizzes,
  type AcademicAssignment,
  type AcademicForum,
  type AcademicGradeItem,
  type AcademicModuleRecord,
  type AcademicQuiz,
} from "@/lib/moodle/academic-details";
import {
  classifyDiagnosticError,
  runDiagnosticProbe,
} from "@/lib/moodle/diagnostic";
import { MoodleError } from "@/lib/moodle/errors";
import {
  traceCourseStage,
  traceMoodleResponseShape,
} from "@/lib/moodle/development-trace";
import type {
  CapabilityCategory,
  MoodleCapabilityResult,
} from "@/lib/moodle/capabilities";
import { getMoodleClient } from "@/lib/moodle/server-client";

export type CourseAcademicData = {
  assignments: AcademicAssignment[];
  quizzes: AcademicQuiz[];
  forums: AcademicForum[];
  grades: AcademicGradeItem[];
  moduleRecords: AcademicModuleRecord[];
  capabilities: MoodleCapabilityResult[];
};

type ProbeSpec<T> = {
  functionName: string;
  category: CapabilityCategory;
  normalize: (raw: unknown) => T[];
  run: () => Promise<unknown>;
};

async function runCourseProbe<T>(
  spec: ProbeSpec<T>,
  courseId: number,
): Promise<{ data: T[]; result: MoodleCapabilityResult }> {
  try {
    const raw = await spec.run();
    traceMoodleResponseShape(courseId, spec.functionName, raw);
    const data = spec.normalize(raw);
    traceCourseStage(
      courseId,
      `enrichment.${spec.functionName}`,
      "OK",
      `items=${data.length}`,
    );
    const result = await runDiagnosticProbe({
      functionName: spec.functionName,
      category: spec.category,
      run: async () => ({ value: data, itemCount: data.length }),
    });
    return { data, result };
  } catch (error) {
    traceCourseStage(
      courseId,
      `enrichment.${spec.functionName}`,
      "FAILED",
      error instanceof MoodleError ? error.code : "UNKNOWN_ERROR",
    );
    if (error instanceof MoodleError && error.code === "INVALID_TOKEN")
      throw error;
    return {
      data: [],
      result: {
        functionName: spec.functionName,
        category: spec.category,
        status: classifyDiagnosticError(error),
        message: "No se pudo consultar esta función para la materia.",
      },
    };
  }
}

export async function getCourseAcademicData(
  token: string,
  courseId: number,
  userId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<CourseAcademicData> {
  const specs: Array<
    ProbeSpec<
      AcademicAssignment | AcademicQuiz | AcademicForum | AcademicModuleRecord
    >
  > = [
    {
      functionName: "mod_assign_get_assignments",
      category: "academic",
      normalize: normalizeAssignments,
      run: () => getRawAssignments(token, [courseId], client),
    },
    {
      functionName: "mod_quiz_get_quizzes_by_courses",
      category: "academic",
      normalize: normalizeQuizzes,
      run: () => getRawQuizzes(token, [courseId], client),
    },
    {
      functionName: "mod_forum_get_forums_by_courses",
      category: "academic",
      normalize: normalizeForums,
      run: () => getRawForums(token, [courseId], client),
    },
    {
      functionName: "mod_page_get_pages_by_courses",
      category: "modules",
      normalize: (raw) => normalizeModuleRecords(raw, "page"),
      run: () => getRawPages(token, [courseId], client),
    },
    {
      functionName: "mod_url_get_urls_by_courses",
      category: "modules",
      normalize: (raw) => normalizeModuleRecords(raw, "url"),
      run: () => getRawUrls(token, [courseId], client),
    },
    {
      functionName: "mod_resource_get_resources_by_courses",
      category: "modules",
      normalize: (raw) => normalizeModuleRecords(raw, "resource"),
      run: () => getRawResources(token, [courseId], client),
    },
    {
      functionName: "mod_folder_get_folders_by_courses",
      category: "modules",
      normalize: (raw) => normalizeModuleRecords(raw, "folder"),
      run: () => getRawFolders(token, [courseId], client),
    },
    {
      functionName: "mod_book_get_books_by_courses",
      category: "modules",
      normalize: (raw) => normalizeModuleRecords(raw, "book"),
      run: () => getRawBooks(token, [courseId], client),
    },
    {
      functionName: "mod_lesson_get_lessons_by_courses",
      category: "modules",
      normalize: (raw) => normalizeModuleRecords(raw, "lesson"),
      run: () => getRawLessons(token, [courseId], client),
    },
    {
      functionName: "mod_feedback_get_feedbacks_by_courses",
      category: "modules",
      normalize: (raw) => normalizeModuleRecords(raw, "feedback"),
      run: () => getRawFeedbacks(token, [courseId], client),
    },
    {
      functionName: "mod_choice_get_choices_by_courses",
      category: "modules",
      normalize: (raw) => normalizeModuleRecords(raw, "choice"),
      run: () => getRawChoices(token, [courseId], client),
    },
  ];

  const settled = await Promise.allSettled(
    specs.map((spec) => runCourseProbe(spec, courseId)),
  );
  const invalidToken = settled.find(
    (entry) =>
      entry.status === "rejected" &&
      entry.reason instanceof MoodleError &&
      entry.reason.code === "INVALID_TOKEN",
  );
  if (invalidToken?.status === "rejected") throw invalidToken.reason;
  const capabilities = settled.flatMap((entry) =>
    entry.status === "fulfilled" ? [entry.value.result] : [],
  );
  const dataAt = (index: number): unknown[] => {
    const entry = settled[index];
    return entry?.status === "fulfilled" ? entry.value.data : [];
  };
  const assignments = dataAt(0) as AcademicAssignment[];
  const quizzes = dataAt(1) as AcademicQuiz[];
  const forums = dataAt(2) as AcademicForum[];
  const moduleRecords = settled
    .slice(3)
    .flatMap((entry) =>
      entry.status === "fulfilled" ? entry.value.data : [],
    ) as AcademicModuleRecord[];

  let grades: AcademicGradeItem[] = [];
  let gradeResult: MoodleCapabilityResult = {
    functionName:
      "gradereport_user_get_grade_items (+ gradereport_user_get_grades_table fallback)",
    category: "academic",
    status: "empty",
    itemCount: 0,
  };
  try {
    const primary = normalizeGrades(
      await getRawGrades(token, courseId, userId, client),
    );
    grades = primary;
    if (primary.length === 0) {
      grades = normalizeGrades(
        await getRawGradesTable(token, courseId, userId, client),
      );
    }
    gradeResult = {
      ...gradeResult,
      status: grades.length ? "supported" : "empty",
      itemCount: grades.length,
    };
    traceCourseStage(
      courseId,
      "enrichment.grades",
      "OK",
      `items=${grades.length}`,
    );
  } catch (error) {
    if (error instanceof MoodleError && error.code === "INVALID_TOKEN")
      throw error;
    try {
      grades = normalizeGrades(
        await getRawGradesTable(token, courseId, userId, client),
      );
      gradeResult = {
        ...gradeResult,
        status: grades.length ? "supported" : "empty",
        itemCount: grades.length,
      };
      traceCourseStage(
        courseId,
        "enrichment.grades",
        "OK",
        `items=${grades.length}`,
      );
    } catch (fallbackError) {
      if (
        fallbackError instanceof MoodleError &&
        fallbackError.code === "INVALID_TOKEN"
      )
        throw fallbackError;
      gradeResult = {
        ...gradeResult,
        status: classifyDiagnosticError(fallbackError),
        message: "No se pudieron consultar las notas de esta materia.",
      };
      traceCourseStage(
        courseId,
        "enrichment.grades",
        "FAILED",
        fallbackError instanceof MoodleError
          ? fallbackError.code
          : "UNKNOWN_ERROR",
      );
    }
  }

  return {
    assignments,
    quizzes,
    forums,
    grades,
    moduleRecords,
    capabilities: [...capabilities, gradeResult],
  };
}
