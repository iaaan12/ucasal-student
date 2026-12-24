import { describe, expect, it } from "vitest";

import { buildStudyMaterialSources } from "@/lib/ai/study-sources";
import type { CourseSection } from "@/lib/moodle/types";

describe("course study sources", () => {
  it("uses loaded Moodle text and exposes PDF extraction only on demand", () => {
    const sections: CourseSection[] = [
      {
        id: 1,
        courseId: 1844,
        name: "Unidad VI",
        summary: "<p>Costos de producción</p>",
        visible: true,
        available: true,
        position: 1,
        modules: [
          {
            id: 8,
            name: "Costos.pdf",
            description: "<p>Material principal</p>",
            type: "resource",
            visible: true,
            available: true,
            contents: [
              {
                index: 0,
                type: "file",
                filename: "costos.pdf",
                mimeType: "application/pdf",
                downloadPath: "/api/files/1844/8/0",
              },
            ],
          },
          {
            id: 9,
            name: "Herramienta externa",
            type: "lti",
            visible: true,
            available: true,
            contents: [],
          },
        ],
      },
    ];

    const sources = buildStudyMaterialSources(1844, sections);

    expect(sources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "section:1844:1",
          text: "Costos de producción",
        }),
        expect.objectContaining({
          id: "module:1844:8",
          text: "Material principal",
        }),
        expect.objectContaining({
          id: "file:1844:8:0",
          textEndpoint: "/api/files/1844/8/0/text",
          text: undefined,
        }),
      ]),
    );
    expect(sources.some((source) => source.id === "module:9")).toBe(false);
  });
});
