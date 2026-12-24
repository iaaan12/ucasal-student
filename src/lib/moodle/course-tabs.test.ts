import { describe, expect, it } from "vitest";

import { getCourseAcademicTabs } from "@/lib/moodle/course-tabs";

describe("course academic tabs", () => {
  it("shows data-backed tabs and hides truly untested capabilities", () => {
    expect(
      getCourseAcademicTabs({
        assignmentsCount: 0,
        quizzesCount: 0,
        forumsCount: 2,
        gradesCount: 0,
        capabilities: [
          {
            functionName: "mod_assign_get_assignments",
            category: "academic",
            status: "empty",
          },
          {
            functionName: "mod_quiz_get_quizzes_by_courses",
            category: "academic",
            status: "not_tested",
          },
        ],
      }),
    ).toEqual([
      ["assignments", "Tareas"],
      ["forums", "Foros"],
    ]);
  });
});
