import { describe, expect, it } from "vitest";

import { summarizeCourseQa } from "@/lib/qa/course-qa";
import type { CourseSection } from "@/lib/moodle/types";

const section = (
  types: CourseSection["modules"][number]["type"][],
): CourseSection => ({
  id: 1,
  courseId: 1844,
  name: "Unidad",
  visible: true,
  available: true,
  position: 0,
  modules: types.map((type, index) => ({
    id: index + 1,
    name: `Módulo ${index + 1}`,
    type,
    visible: true,
    available: true,
    contents: [],
  })),
});

describe("course QA summary", () => {
  it("keeps unknown Moodle modules visible with a local fallback action", () => {
    const base = section(["resource", "unknown"]);
    base.modules[0].contents = [
      {
        index: 0,
        type: "file",
        filename: "guia.pdf",
        downloadPath: "/api/files/1844/1/0",
      },
    ];
    const result = summarizeCourseQa(
      { id: 1844, name: "Microeconomía" },
      [base],
      { assignments: 1, quizzes: 2, forums: 3, enrichmentFailures: 0 },
    );

    expect(result.status).toBe("partial_expected");
    expect(result.modules).toBe(2);
    expect(result.moduleTypes).toMatchObject({ resource: 1, unknown: 1 });
    expect(result.deadActionableModules).toHaveLength(0);
  });

  it("treats an unknown module with a real Moodle URL as an expected fallback", () => {
    const result = summarizeCourseQa(
      { id: 1323, name: "Teología" },
      [
        {
          ...section(["unknown"]),
          modules: [
            {
              ...section(["unknown"]).modules[0],
              url: "https://campus.test/mod/custom/view.php?id=1",
            },
          ],
        },
      ],
      { assignments: 0, quizzes: 0, forums: 0, enrichmentFailures: 0 },
    );
    expect(result.status).toBe("partial_expected");
    expect(result.deadActionableModules).toHaveLength(0);
  });

  it("classifies a valid external plugin fallback as expected partial", () => {
    const result = summarizeCourseQa(
      { id: 1323, name: "Teología" },
      [section(["external"])],
      { assignments: 0, quizzes: 0, forums: 0, enrichmentFailures: 0 },
    );

    expect(result.status).toBe("partial_expected");
    expect(result.expectedFallbacks).toBe(1);
    expect(result.unknownModules).toBe(0);
  });

  it("reports optional enrichment failures without losing course content", () => {
    const result = summarizeCourseQa(
      { id: 2, name: "Curso" },
      [section(["folder"])],
      { assignments: 0, quizzes: 0, forums: 0, enrichmentFailures: 1 },
    );

    expect(result.status).toBe("partial");
    expect(result.content).toBe(true);
    expect(result.modules).toBe(1);
  });

  it("represents a failed contents request without throwing the whole audit", () => {
    const result = summarizeCourseQa(
      { id: 3, name: "Restringido" },
      null,
      null,
      "MOODLE_EXCEPTION",
    );

    expect(result.status).toBe("failed");
    expect(result.content).toBe(false);
    expect(result.errorCode).toBe("MOODLE_EXCEPTION");
  });
});
