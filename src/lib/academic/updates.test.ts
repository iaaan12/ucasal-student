import { describe, expect, it } from "vitest";

import {
  detectCalendarUpdates,
  detectCourseUpdates,
  detectNotificationUpdates,
  groupAcademicUpdateDay,
  markAcademicUpdateSeen,
  mergeAcademicUpdates,
} from "@/lib/academic/updates";
import type {
  AcademicEvent,
  AcademicNotification,
  CourseSection,
} from "@/lib/moodle/types";

const detectedAt = Date.parse("2026-08-11T15:00:00.000Z");

function section(modules: CourseSection["modules"]): CourseSection {
  return {
    id: 1,
    courseId: 1844,
    name: "Unidad VI",
    visible: true,
    available: true,
    position: 1,
    modules,
  };
}

describe("academic updates", () => {
  it("detects a new module and its files with stable ids", () => {
    const next = [
      section([
        {
          id: 927,
          name: "Costos de corto plazo",
          type: "resource",
          visible: true,
          available: true,
          contents: [
            {
              index: 0,
              type: "file",
              filename: "costos.pdf",
              modifiedAt: "2026-08-11T14:00:00.000Z",
              downloadPath: "/api/files/1844/927/0",
            },
          ],
        },
      ]),
    ];

    const updates = detectCourseUpdates({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      previousSections: [],
      currentSections: next,
      detectedAt,
    });

    expect(updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "new_module:1844:module:927",
          type: "new_module",
          entityId: "module:927",
        }),
        expect.objectContaining({
          id: "new_file:1844:module:927:file:costos.pdf:2026-08-11T14%3A00%3A00.000Z",
          type: "new_file",
          url: "/api/files/1844/927/0",
        }),
      ]),
    );
  });

  it("detects changed due dates and does not diff descriptions", () => {
    const previous = section([
      {
        id: 928,
        name: "TP Costos",
        description: "<p>Texto anterior</p>",
        type: "assign",
        visible: true,
        available: true,
        dueAt: "2026-08-17T02:59:00.000Z",
        contents: [],
      },
    ]);
    const current = section([
      {
        ...previous.modules[0],
        description: "<p>Texto nuevo</p>",
        dueAt: "2026-08-19T02:59:00.000Z",
      },
    ]);

    const updates = detectCourseUpdates({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      previousSections: [previous],
      currentSections: [current],
      detectedAt,
    });

    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({
      id: "due_date_changed:1844:module:928:2026-08-19T02%3A59%3A00.000Z",
      type: "due_date_changed",
      previousValue: "2026-08-17T02:59:00.000Z",
      currentValue: "2026-08-19T02:59:00.000Z",
    });
  });

  it("detects removed modules and availability changes", () => {
    const previous = section([
      {
        id: 929,
        name: "Foro",
        type: "forum",
        visible: true,
        available: true,
        contents: [],
      },
      {
        id: 930,
        name: "Quiz",
        type: "quiz",
        visible: true,
        available: true,
        contents: [],
      },
    ]);
    const current = section([{ ...previous.modules[1], available: false }]);

    const updates = detectCourseUpdates({
      userId: 9,
      courseId: 1844,
      courseName: "Microeconomía",
      previousSections: [previous],
      currentSections: [current],
      detectedAt,
    });

    expect(updates.map((update) => update.type).sort()).toEqual([
      "availability_changed",
      "module_removed",
    ]);
  });

  it("detects added and structurally changed calendar events", () => {
    const previous: AcademicEvent[] = [
      {
        id: "7",
        title: "TP Costos",
        type: "assignment",
        startAt: "2026-08-17T02:59:00.000Z",
        courseId: 1844,
        courseName: "Microeconomía",
      },
    ];
    const current: AcademicEvent[] = [
      { ...previous[0], startAt: "2026-08-19T02:59:00.000Z" },
      {
        id: "8",
        title: "Clase de consulta",
        type: "event",
        startAt: "2026-08-20T21:00:00.000Z",
        courseId: 1844,
        courseName: "Microeconomía",
      },
    ];

    expect(
      detectCalendarUpdates({ userId: 9, previous, current, detectedAt }).map(
        (update) => update.type,
      ),
    ).toEqual(["calendar_event_added", "calendar_event_changed"]);
  });

  it("creates Moodle notification updates once", () => {
    const notification: AcademicNotification = {
      id: "55",
      title: "Nuevo mensaje",
      createdAt: "2026-08-11T14:30:00.000Z",
      read: false,
      courseId: 1844,
      courseName: "Microeconomía",
    };
    const detected = detectNotificationUpdates({
      userId: 9,
      previous: [],
      current: [notification],
      detectedAt,
    });

    expect(detected[0]).toMatchObject({
      id: "moodle_notification:1844:notification:55",
      type: "moodle_notification",
      createdAt: Date.parse(notification.createdAt),
    });
    expect(mergeAcademicUpdates(detected, detected)).toHaveLength(1);
  });

  it("marks only the selected update as seen locally", () => {
    const updates = detectNotificationUpdates({
      userId: 9,
      previous: [],
      current: [
        {
          id: "55",
          title: "Uno",
          createdAt: "2026-08-11T14:30:00.000Z",
          read: false,
        },
        {
          id: "56",
          title: "Dos",
          createdAt: "2026-08-11T14:31:00.000Z",
          read: false,
        },
      ],
      detectedAt,
    });

    const next = markAcademicUpdateSeen(updates, updates[0].id);

    expect(next.find((update) => update.id === updates[0].id)?.seen).toBe(true);
    expect(next.find((update) => update.id === updates[1].id)?.seen).toBe(
      false,
    );
  });

  it("groups updates by the Salta calendar day", () => {
    const now = new Date("2026-08-11T15:00:00.000Z");

    expect(
      groupAcademicUpdateDay(Date.parse("2026-08-11T02:30:00.000Z"), now),
    ).toBe("yesterday");
    expect(
      groupAcademicUpdateDay(Date.parse("2026-08-11T04:00:00.000Z"), now),
    ).toBe("today");
    expect(
      groupAcademicUpdateDay(Date.parse("2026-08-08T15:00:00.000Z"), now),
    ).toBe("earlier");
  });
});
