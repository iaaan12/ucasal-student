import { describe, expect, it } from "vitest";

import {
  classifyDiagnosticError,
  runDiagnosticProbe,
  summarizeModuleTypes,
} from "@/lib/moodle/diagnostic";
import { MoodleError } from "@/lib/moodle/errors";

describe("Moodle diagnostics", () => {
  it("marks a successful empty response as supported and empty", async () => {
    await expect(
      runDiagnosticProbe({
        functionName: "mod_assign_get_assignments",
        category: "academic",
        run: async () => ({ value: [], itemCount: 0 }),
      }),
    ).resolves.toMatchObject({ status: "empty", itemCount: 0 });
  });

  it("maps unavailable functions and permissions without leaking raw details", async () => {
    await expect(
      runDiagnosticProbe({
        functionName: "mod_quiz_get_quizzes_by_courses",
        category: "academic",
        run: async () => {
          throw new MoodleError(
            "FUNCTION_NOT_AVAILABLE",
            undefined,
            "secret-function",
          );
        },
      }),
    ).resolves.toMatchObject({
      status: "unsupported",
      moodleErrorCode: "secret-function",
    });
    await expect(
      runDiagnosticProbe({
        functionName: "mod_forum_get_forums_by_courses",
        category: "academic",
        run: async () => {
          throw new MoodleError(
            "PERMISSION_DENIED",
            undefined,
            "private-detail",
          );
        },
      }),
    ).resolves.toMatchObject({
      status: "forbidden",
      moodleErrorCode: "private-detail",
    });
    expect(classifyDiagnosticError(new MoodleError("HTTP", 503))).toBe("error");
  });

  it("sanitizes diagnostic fields that resemble credentials", async () => {
    const result = await runDiagnosticProbe({
      functionName: "mod_assign_get_assignments",
      category: "academic",
      run: async () => {
        throw new MoodleError(
          "MOODLE_EXCEPTION",
          undefined,
          "token=super-secret",
          "password=hidden",
        );
      },
    });
    expect(JSON.stringify(result)).not.toContain("super-secret");
    expect(JSON.stringify(result)).not.toContain("hidden");
  });

  it("does not turn token expiry into a normal capability result", async () => {
    await expect(
      runDiagnosticProbe({
        functionName: "core_course_get_contents",
        category: "core",
        run: async () => {
          throw new MoodleError("INVALID_TOKEN");
        },
      }),
    ).rejects.toMatchObject({ code: "INVALID_TOKEN" });
  });

  it("reports unknown and custom module names instead of dropping them", () => {
    expect(
      summarizeModuleTypes([
        [
          {
            modules: [
              { id: 1, modname: "attendance", name: "Asistencia" },
              { id: 2, name: "Sin tipo" },
            ],
          },
        ],
      ]),
    ).toEqual([
      { type: "attendance", count: 1, names: ["Asistencia"] },
      { type: "unknown", count: 1, names: ["Sin tipo"] },
    ]);
  });

  it("counts modules when core contents is wrapped under sections", () => {
    expect(
      summarizeModuleTypes([
        {
          sections: [
            { modules: [{ id: 1, modname: "resource", name: "PDF" }] },
          ],
        },
      ]),
    ).toEqual([{ type: "resource", count: 1 }]);
  });
});
