import { describe, expect, it } from "vitest";

import {
  buildCourseSearchDocuments,
  buildSummarySearchDocument,
  buildUpdateSearchDocuments,
  mergeSearchDocuments,
  normalizeSearchText,
  replaceCourseSearchDocuments,
  searchDocuments,
} from "@/lib/search/academic-search";
import type { CourseSection } from "@/lib/moodle/types";

const sections: CourseSection[] = [
  {
    id: 4,
    courseId: 1844,
    name: "Unidad VI — Costos",
    visible: true,
    available: true,
    position: 4,
    modules: [
      {
        id: 99,
        name: "Costos de corto plazo.pdf",
        description: "Costo marginal y costo medio",
        type: "resource",
        visible: true,
        available: true,
        contents: [
          {
            index: 0,
            type: "file",
            filename: "costos-corto-plazo.pdf",
            downloadPath: "/api/files/1844/99/0",
          },
        ],
      },
    ],
  },
];

describe("local academic search", () => {
  it("indexes saved summaries inside the owning user and course", () => {
    const document = buildSummarySearchDocument({
      id: "summary:1844:abc",
      userId: 42,
      courseId: 1844,
      courseName: "Microeconomía",
      title: "Unidad VI — Costos",
      text: "Costo marginal y costo medio",
    });
    expect(document).toMatchObject({
      userId: 42,
      courseId: 1844,
      type: "summary",
      url: "/materias/1844?tab=study",
    });
  });

  it("normalizes accents and case", () => {
    expect(normalizeSearchText("  Administración PÚBLICA ")).toBe(
      "administracion publica",
    );
  });

  it("indexes sections, modules and files from already loaded content", () => {
    const documents = buildCourseSearchDocuments({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      courseUrl: "/materias/1844",
      sections,
    });

    expect(documents.map((document) => document.type)).toEqual([
      "course",
      "section",
      "module",
      "file",
    ]);
    expect(documents[3]).toMatchObject({
      userId: 9,
      title: "costos-corto-plazo.pdf",
      url: "/api/files/1844/99/0",
    });
  });

  it("indexes the original and presentation course names without changing its id route", () => {
    const documents = buildCourseSearchDocuments({
      userId: 9,
      courseId: 1844,
      courseName:
        "10-11-14-133-ECONOMÍA I/MICROECONOMÍA - 1° semestre - Presencial",
      courseDisplayName: "Microeconomía",
      courseDisplaySubtitle: "1° semestre · Presencial",
      courseUrl: "/materias/1844",
      sections: [],
    });

    expect(documents[0]).toMatchObject({
      id: "course:1844",
      title: "Microeconomía",
      subtitle: "1° semestre · Presencial",
      courseName:
        "10-11-14-133-ECONOMÍA I/MICROECONOMÍA - 1° semestre - Presencial",
      url: "/materias/1844",
    });
    expect(documents[0].searchableText).toContain("ECONOMÍA I/MICROECONOMÍA");
    expect(documents[0].searchableText).toContain("Microeconomía");
    expect(documents[0].searchableText).toContain("1° semestre");
  });

  it("ranks title matches before body and supports partial matches", () => {
    const documents = buildCourseSearchDocuments({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      courseUrl: "/materias/1844",
      sections,
    });

    const results = searchDocuments(documents, "cost marg", 9);

    expect(results[0].type).toBe("module");
    expect(results.some((result) => result.type === "file")).toBe(true);
  });

  it("searches across courses while isolating users", () => {
    const first = buildCourseSearchDocuments({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      courseUrl: "/materias/1844",
      sections,
    });
    const second = buildCourseSearchDocuments({
      userId: 9,
      courseId: 657,
      courseName: "Administración",
      courseUrl: "/materias/657",
      sections: [],
    });
    const otherUser = first.map((document) => ({ ...document, userId: 10 }));
    const index = mergeSearchDocuments([...first, ...otherUser], second);

    expect(searchDocuments(index, "administracion", 9)[0].courseId).toBe(657);
    expect(searchDocuments(index, "costos", 10)).toHaveLength(3);
    expect(searchDocuments(index, "costos", 11)).toHaveLength(0);
  });

  it("replaces stale documents only for the indexed user and course", () => {
    const documents = buildCourseSearchDocuments({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      courseUrl: "/materias/1844",
      sections,
    });
    const otherUser = documents.map((document) => ({
      ...document,
      userId: 10,
    }));
    const replacement = documents.filter(
      (document) => document.type === "course",
    );

    const next = replaceCourseSearchDocuments(
      [...documents, ...otherUser],
      9,
      1844,
      replacement,
    );

    expect(next.filter((document) => document.userId === 9)).toHaveLength(1);
    expect(next.filter((document) => document.userId === 10)).toHaveLength(4);
  });

  it("indexes detected updates without exposing another user", () => {
    const documents = buildUpdateSearchDocuments(9, [
      {
        id: "new_file:1844:module:99",
        userId: 9,
        type: "new_file",
        courseId: 1844,
        courseName: "Microeconomía",
        title: "Nuevo archivo",
        description: "Costos marginales.pdf",
        createdAt: Date.now(),
        detectedAt: Date.now(),
        seen: false,
        url: "/api/files/1844/99/0",
      },
    ]);

    expect(searchDocuments(documents, "marginales", 9)[0]).toMatchObject({
      type: "update",
      courseId: 1844,
    });
    expect(searchDocuments(documents, "marginales", 10)).toHaveLength(0);
  });
});
