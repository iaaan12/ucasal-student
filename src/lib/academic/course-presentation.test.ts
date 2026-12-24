import { describe, expect, it } from "vitest";

import { presentCourse } from "@/lib/academic/course-presentation";

describe("course presentation", () => {
  it("simplifies a Moodle name while retaining academic context", () => {
    expect(
      presentCourse({
        id: 1,
        name: "10-11-14-133-MATEMÁTICA FINANCIERA - 2° semestre - Presencial",
      }),
    ).toEqual({
      displayName: "Matemática Financiera",
      displaySubtitle: "2° semestre · Presencial",
      themeVariant: "math-finance",
    });
  });

  it("uses a strong override for Economia I/Microeconomia", () => {
    expect(
      presentCourse({
        name: "10-11-14-133-ECONOMÍA I/MICROECONOMÍA - 1° semestre - Presencial",
      }),
    ).toMatchObject({
      displayName: "Microeconomía",
      displaySubtitle: "1° semestre · Presencial",
      themeVariant: "economics",
    });
  });

  it("keeps an unrecognized name non-empty and uses the academic fallback theme", () => {
    const result = presentCourse({
      name: "Curso especial sin clasificación 2026",
    });

    expect(result.displayName).not.toBe("");
    expect(result.displayName).toContain("Curso");
    expect(result.displayName.toLocaleLowerCase("es-AR")).toContain("especial");
    expect(result.themeVariant).toBe("academic");
  });
});
