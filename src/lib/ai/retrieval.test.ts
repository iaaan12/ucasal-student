import { describe, expect, it } from "vitest";

import {
  retrieveCourseContext,
  resolveCitedSources,
  type CourseKnowledgeSource,
} from "@/lib/ai/retrieval";

const sources: CourseKnowledgeSource[] = [
  {
    id: "module:1",
    userId: 9,
    courseId: 1844,
    title: "Unidad VI — Costos",
    type: "module",
    text: "El costo marginal expresa la variación del costo total ante una unidad adicional.",
    url: "/materias/1844#module-1",
  },
  {
    id: "file:2:page:4",
    userId: 9,
    courseId: 1844,
    title: "Elasticidad.pdf",
    type: "file",
    text: "La elasticidad precio relaciona variaciones porcentuales de precio y cantidad.",
    url: "/api/files/1844/2/0",
    page: 4,
  },
  {
    id: "module:3",
    userId: 9,
    courseId: 657,
    title: "Administración",
    type: "module",
    text: "Estructuras organizacionales.",
    url: "/materias/657#module-3",
  },
  {
    id: "module:4",
    userId: 10,
    courseId: 1844,
    title: "Costos privados",
    type: "module",
    text: "Contenido de otro usuario.",
    url: "/materias/1844#module-4",
  },
];

describe("course AI context retrieval", () => {
  it("returns only relevant sources from the selected user and course", () => {
    const result = retrieveCourseContext({
      question: "¿Qué es el costo marginal?",
      sources,
      userId: 9,
      courseId: 1844,
      maxCharacters: 4_000,
    });

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: "module:1",
      title: "Unidad VI — Costos",
    });
    expect(result[0].text).toContain("costo marginal");
  });

  it("preserves reliable PDF page citations", () => {
    const result = retrieveCourseContext({
      question: "elasticidad precio",
      sources,
      userId: 9,
      courseId: 1844,
      maxCharacters: 4_000,
    });

    expect(result[0]).toMatchObject({
      id: "file:2:page:4",
      page: 4,
      url: "/api/files/1844/2/0",
    });
  });

  it("returns no context when the available material is unrelated or absent", () => {
    expect(
      retrieveCourseContext({
        question: "teoría monetaria",
        sources,
        userId: 9,
        courseId: 1844,
        maxCharacters: 4_000,
      }),
    ).toEqual([]);
    expect(
      retrieveCourseContext({
        question: "costos",
        sources: [],
        userId: 9,
        courseId: 1844,
        maxCharacters: 4_000,
      }),
    ).toEqual([]);
  });

  it("drops fabricated source ids and falls back to retrieved evidence", () => {
    const retrieved = retrieveCourseContext({
      question: "costo marginal",
      sources,
      userId: 9,
      courseId: 1844,
      maxCharacters: 4_000,
    });

    expect(resolveCitedSources(["module:1", "invented"], retrieved)).toEqual([
      expect.objectContaining({ id: "module:1" }),
    ]);
    expect(resolveCitedSources([], retrieved)).toEqual(retrieved);
  });
});
