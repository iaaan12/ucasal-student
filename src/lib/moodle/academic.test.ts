import { describe, expect, it } from "vitest";

import {
  groupAcademicDate,
  normalizeCalendarEvents,
  normalizeNotifications,
} from "@/lib/moodle/academic";

const baseUrl = "https://campus.example.edu.ar";

describe("academic Moodle normalizers", () => {
  it("normalizes calendar events and preserves only evidence-based types", () => {
    const events = normalizeCalendarEvents(
      {
        events: [
          {
            id: 1,
            name: "TP Costos",
            description: "<p>Entregar trabajo</p>",
            timestart: 1_800_000_000,
            timeduration: 3_600,
            eventtype: "duedate",
            modulename: "assign",
            instance: 44,
            courseid: 42,
            course: { id: 42, fullname: "Microeconomía" },
            viewurl: `${baseUrl}/mod/assign/view.php?id=44&token=secret`,
          },
          {
            id: 2,
            name: "Examen final",
            timestart: 1_800_000_100,
            eventtype: "exam",
          },
        ],
      },
      baseUrl,
    );

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      id: "1",
      moodleId: 1,
      courseId: 42,
      courseName: "Microeconomía",
      title: "TP Costos",
      type: "assignment",
      startAt: new Date(1_800_000_000_000).toISOString(),
    });
    expect(events[1].type).toBe("exam");
    expect(JSON.stringify(events)).not.toContain("secret");
  });

  it("normalizes notification read state and stable IDs", () => {
    const notifications = normalizeNotifications(
      {
        notifications: [
          {
            id: 8,
            subject: "Nuevo material",
            fullmessagehtml: "<p>Disponible</p>",
            timecreated: 1_800_000_000,
            timeread: 0,
            component: "mod_resource",
            contexturl: `${baseUrl}/mod/resource/view.php?id=7&token=secret`,
          },
        ],
      },
      baseUrl,
    );

    expect(notifications[0]).toMatchObject({
      id: "8",
      title: "Nuevo material",
      message: "<p>Disponible</p>",
      read: false,
      component: "mod_resource",
    });
    expect(notifications[0].url).not.toContain("token");
  });

  it("groups dates in Salta time without guessing an event type", () => {
    const now = new Date("2026-08-10T12:00:00.000Z");

    expect(groupAcademicDate("2026-08-10T20:00:00.000Z", now)).toBe("today");
    expect(groupAcademicDate("2026-08-11T20:00:00.000Z", now)).toBe("tomorrow");
    expect(groupAcademicDate("2026-08-09T20:00:00.000Z", now)).toBe("overdue");
  });
});
