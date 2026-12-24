import { describe, expect, it, vi } from "vitest";

import { getCourseAcademicData } from "@/lib/moodle/course-academic";
import { MoodleError } from "@/lib/moodle/errors";

describe("course academic enrichment", () => {
  it("keeps partial Promise.allSettled results and uses the grades fallback", async () => {
    const call = vi.fn(async (_token: string, functionName: string) => {
      if (functionName === "mod_assign_get_assignments")
        return { assignments: [] };
      if (functionName === "mod_quiz_get_quizzes_by_courses")
        throw new MoodleError("FUNCTION_NOT_AVAILABLE");
      if (functionName === "mod_forum_get_forums_by_courses")
        return { forums: [{ id: 7, name: "Foro" }] };
      if (functionName === "gradereport_user_get_grade_items")
        throw new MoodleError("FUNCTION_NOT_AVAILABLE");
      if (functionName === "gradereport_user_get_grades_table")
        return {
          gradeitems: [{ id: 4, itemname: "Parcial", grade: 8, grademax: 10 }],
        };
      return [];
    });

    const data = await getCourseAcademicData("token", 42, 9, { call } as never);

    expect(data.assignments).toEqual([]);
    expect(data.forums).toEqual([
      expect.objectContaining({ id: 7, name: "Foro" }),
    ]);
    expect(data.grades).toEqual([
      expect.objectContaining({ name: "Parcial", grade: 8 }),
    ]);
    expect(data.capabilities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          functionName: "mod_assign_get_assignments",
          status: "empty",
        }),
        expect.objectContaining({
          functionName: "mod_quiz_get_quizzes_by_courses",
          status: "unsupported",
        }),
        expect.objectContaining({
          functionName: expect.stringContaining(
            "gradereport_user_get_grade_items",
          ),
          status: "supported",
        }),
      ]),
    );
    expect(call).toHaveBeenCalledWith(
      "token",
      "gradereport_user_get_grades_table",
      expect.anything(),
      expect.anything(),
    );
  });
});
