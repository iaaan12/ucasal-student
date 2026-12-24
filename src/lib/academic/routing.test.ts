import { describe, expect, it } from "vitest";

import {
  resolveAcademicDestination,
  safeAcademicHref,
} from "@/lib/academic/routing";

describe("academic routing", () => {
  it("keeps safe relative destinations and course fallbacks", () => {
    expect(resolveAcademicDestination({ url: "/materias/7#module-1" })).toEqual(
      {
        href: "/materias/7#module-1",
      },
    );
    expect(resolveAcademicDestination({ courseId: 7 })).toEqual({
      href: "/materias/7",
    });
  });

  it("opens external destinations in a separate safe context", () => {
    expect(
      resolveAcademicDestination({
        url: "https://campus.test/mod/assign/view.php?id=1",
      }),
    ).toMatchObject({
      href: "https://campus.test/mod/assign/view.php?id=1",
      target: "_blank",
      rel: "noopener noreferrer",
    });
  });

  it("preserves legitimate external query parameters", () => {
    expect(
      resolveAcademicDestination({
        url: "https://example.com/resource?id=123&foo=bar&state=ready",
      }),
    ).toMatchObject({
      href: "https://example.com/resource?id=123&foo=bar&state=ready",
    });
  });

  it("resolves relative Moodle paths against the configured Moodle origin", () => {
    expect(
      resolveAcademicDestination({
        url: "/mod/url/view.php?id=123",
        moodleBaseUrl:
          "https://economia-administracion.campusvirtual.ucasal.edu.ar",
      }),
    ).toMatchObject({
      href: "https://economia-administracion.campusvirtual.ucasal.edu.ar/mod/url/view.php?id=123",
    });
  });

  it("rejects dangerous schemes and protocol-relative URLs", () => {
    expect(safeAcademicHref("javascript:alert(1)")).toBeUndefined();
    expect(safeAcademicHref("data:text/html,hello")).toBeUndefined();
    expect(safeAcademicHref("//evil.test/path")).toBeUndefined();
  });
});
