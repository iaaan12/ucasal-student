import { describe, expect, it } from "vitest";

import {
  resolveModuleAction,
  safeAcademicUrl,
} from "@/lib/moodle/module-actions";
import type { CourseModule } from "@/lib/moodle/types";

function module(overrides: Partial<CourseModule>): CourseModule {
  return {
    id: 1,
    name: "Actividad",
    type: "unknown",
    visible: true,
    available: true,
    contents: [],
    ...overrides,
  };
}

describe("canonical Moodle module actions", () => {
  it("routes assignments and LTI to the real Moodle module URL", () => {
    expect(
      resolveModuleAction(
        module({
          type: "assign",
          url: "https://campus.test/mod/assign/view.php?id=10",
        }),
        { courseId: 7 },
      ),
    ).toMatchObject({
      kind: "moodle",
      href: "https://campus.test/mod/assign/view.php?id=10",
    });
    expect(
      resolveModuleAction(
        module({
          type: "lti",
          url: "https://campus.test/mod/lti/view.php?id=11",
        }),
        { courseId: 7 },
      ),
    ).toMatchObject({ kind: "moodle", label: "Abrir herramienta" });
  });

  it("keeps URL modules actionable without fabricating the provider destination", () => {
    expect(
      resolveModuleAction(
        module({
          type: "url",
          url: "https://campus.test/mod/url/view.php?id=12",
        }),
        { courseId: 7 },
      ),
    ).toMatchObject({
      kind: "moodle",
      href: "https://campus.test/mod/url/view.php?id=12",
    });
    expect(
      resolveModuleAction(
        module({ type: "url", url: "https://example.org/material" }),
        { courseId: 7 },
      ),
    ).toMatchObject({ kind: "external", href: "https://example.org/material" });
  });

  it("resolves relative module URLs against Moodle and preserves external queries", () => {
    expect(
      resolveModuleAction(
        module({ type: "url", url: "/mod/url/view.php?id=12" }),
        {
          courseId: 7,
          moodleBaseUrl:
            "https://economia-administracion.campusvirtual.ucasal.edu.ar",
        },
      ),
    ).toMatchObject({
      kind: "moodle",
      href: "https://economia-administracion.campusvirtual.ucasal.edu.ar/mod/url/view.php?id=12",
    });
    expect(
      resolveModuleAction(
        module({
          type: "url",
          url: "https://example.org/material?id=123&state=ready",
        }),
        { courseId: 7 },
      ),
    ).toMatchObject({
      kind: "external",
      href: "https://example.org/material?id=123&state=ready",
    });
  });

  it("uses the existing file proxy for resources and a safe internal anchor for folders", () => {
    expect(
      resolveModuleAction(
        module({
          type: "resource",
          contents: [
            {
              index: 0,
              type: "file",
              filename: "guia.pdf",
              downloadPath: "/api/files/7/1/0",
            },
          ],
        }),
        { courseId: 7 },
      ),
    ).toMatchObject({ kind: "file", href: "/api/files/7/1/0" });
    expect(
      resolveModuleAction(
        module({
          type: "folder",
          contents: [{ index: 0, type: "file", filename: "a.pdf" }],
        }),
        { courseId: 7 },
      ),
    ).toMatchObject({
      kind: "internal",
      href: "/materias/7#module-1",
    });
  });

  it("returns no action for labels and rejects dangerous protocols", () => {
    expect(
      resolveModuleAction(module({ type: "label" }), { courseId: 7 }),
    ).toMatchObject({ kind: "none" });
    expect(safeAcademicUrl("javascript:alert(1)")).toBeUndefined();
    expect(safeAcademicUrl("data:text/html,hello")).toBeUndefined();
  });

  it("keeps unknown modules in the Moodle fallback path", () => {
    expect(
      resolveModuleAction(
        module({ url: "https://campus.test/mod/custom/view.php?id=99" }),
        { courseId: 7 },
      ),
    ).toMatchObject({ kind: "moodle", label: "Abrir en Moodle" });
  });

  it("gives every actionable module type a destination", () => {
    const url = "https://campus.test/mod/module/view.php?id=1";
    for (const type of [
      "page",
      "forum",
      "quiz",
      "assign",
      "lti",
      "url",
    ] as const) {
      expect(
        resolveModuleAction(module({ type, url }), { courseId: 7 }).kind,
      ).not.toBe("none");
    }
    expect(
      resolveModuleAction(module({ type: "label" }), { courseId: 7 }).kind,
    ).toBe("none");
    expect(
      resolveModuleAction(module({ type: "unknown" }), { courseId: 7 }),
    ).toMatchObject({
      kind: "internal",
      href: "/materias/7#module-1",
    });
  });

  it("removes Moodle token parameters before exposing a destination", () => {
    const action = resolveModuleAction(
      module({
        type: "assign",
        url: "https://campus.test/mod/assign/view.php?id=1&wstoken=secret",
      }),
      { courseId: 7, moodleBaseUrl: "https://campus.test" },
    );
    expect(action).toMatchObject({ kind: "moodle" });
    expect(JSON.stringify(action)).not.toContain("secret");
  });

  it("does not strip signed query parameters from a different origin", () => {
    const action = resolveModuleAction(
      module({
        type: "url",
        url: "https://signed.example.com/mod/url/view.php?id=1&token=signature",
      }),
      {
        courseId: 7,
        moodleBaseUrl: "https://campus.test",
      },
    );
    expect(action).toMatchObject({
      kind: "external",
      href: "https://signed.example.com/mod/url/view.php?id=1&token=signature",
    });
  });
});
