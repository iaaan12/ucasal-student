import { describe, expect, it } from "vitest";

import { enrichCourseModules } from "@/lib/moodle/enrichment";

describe("course module enrichment", () => {
  it("maps assignment dates and preserves unknown modules", () => {
    const sections = enrichCourseModules({
      courseContents: [
        {
          id: 1,
          courseId: 42,
          name: "Unidad",
          visible: true,
          available: true,
          position: 0,
          modules: [
            {
              id: 10,
              instanceId: 7,
              name: "Entrega",
              type: "assign",
              visible: true,
              available: true,
              contents: [],
            },
            {
              id: 11,
              instanceId: 8,
              name: "Plugin",
              type: "unknown",
              visible: true,
              available: true,
              contents: [],
            },
          ],
        },
      ],
      assignments: [
        {
          id: 7,
          name: "Entrega",
          dueAt: "2026-08-20T12:00:00.000Z",
          attachmentCount: 0,
        },
      ],
      capabilities: [
        {
          functionName: "mod_assign_get_assignments",
          category: "academic",
          status: "supported",
        },
      ],
    });

    expect(sections[0]?.modules[0]).toMatchObject({
      dueAt: "2026-08-20T12:00:00.000Z",
      sourceCapabilities: ["mod_assign_get_assignments"],
    });
    expect(sections[0]?.modules[1]).toMatchObject({
      type: "unknown",
      sourceCapabilities: ["core_course_get_contents"],
    });
  });
});
