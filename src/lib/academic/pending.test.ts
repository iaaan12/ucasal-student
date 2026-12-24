import { describe, expect, it } from "vitest";

import {
  buildPendingItems,
  groupPendingDate,
  selectDashboardPending,
  visiblePendingItems,
} from "@/lib/academic/pending";
import type { AcademicEvent } from "@/lib/moodle/types";

const now = new Date("2026-08-11T15:00:00.000Z");

function event(
  id: string,
  startAt: string,
  overrides: Partial<AcademicEvent> = {},
): AcademicEvent {
  return {
    id,
    title: `Evento ${id}`,
    type: "assignment",
    startAt,
    courseId: 1844,
    courseName: "Microeconomía",
    ...overrides,
  };
}

describe("global pending items", () => {
  it("classifies deadlines in the Salta timezone", () => {
    expect(groupPendingDate("2026-08-10T21:00:00.000Z", now)).toBe("overdue");
    expect(groupPendingDate("2026-08-11T21:00:00.000Z", now)).toBe("today");
    expect(groupPendingDate("2026-08-12T21:00:00.000Z", now)).toBe("tomorrow");
    expect(groupPendingDate("2026-08-15T21:00:00.000Z", now)).toBe("thisWeek");
    expect(groupPendingDate("2026-08-30T21:00:00.000Z", now)).toBe("upcoming");
    expect(groupPendingDate(undefined, now)).toBe("undated");
  });

  it("maps real Moodle event types without inventing completion", () => {
    const items = buildPendingItems(
      [
        event("1", "2026-08-11T21:00:00.000Z"),
        event("2", "2026-08-12T21:00:00.000Z", { type: "quiz" }),
        event("3", "2026-08-13T21:00:00.000Z", { type: "event" }),
      ],
      now,
    );

    expect(items.map((item) => item.type)).toEqual([
      "assignment",
      "quiz",
      "event",
    ]);
    expect(items[0]).toMatchObject({
      id: "event:1",
      dueAt: "2026-08-11T21:00:00.000Z",
      overdue: false,
    });
    expect(items[0]).not.toHaveProperty("completed");
  });

  it("hides Moodle-completed items by default and supports filters", () => {
    const items = buildPendingItems(
      [
        event("1", "2026-08-10T21:00:00.000Z"),
        event("2", "2026-08-12T21:00:00.000Z", {
          type: "quiz",
          completed: true,
        }),
      ],
      now,
    );

    expect(visiblePendingItems(items, { filter: "all" })).toHaveLength(1);
    expect(visiblePendingItems(items, { filter: "overdue" })[0].id).toBe(
      "event:1",
    );
    expect(visiblePendingItems(items, { filter: "completed" })[0].id).toBe(
      "event:2",
    );
    expect(visiblePendingItems(items, { filter: "quizzes" })).toHaveLength(0);
  });

  it("selects the dashboard hero by overdue, today, tomorrow and next", () => {
    const items = buildPendingItems(
      [
        event("future", "2026-08-20T21:00:00.000Z"),
        event("tomorrow", "2026-08-12T21:00:00.000Z"),
        event("today", "2026-08-11T21:00:00.000Z"),
        event("overdue", "2026-08-10T21:00:00.000Z"),
        event("done", "2026-08-09T21:00:00.000Z", { completed: true }),
      ],
      now,
    );

    expect(selectDashboardPending(items, now)?.id).toBe("event:overdue");
    expect(
      selectDashboardPending(
        items.filter((item) => !item.overdue),
        now,
      )?.id,
    ).toBe("event:today");
  });
});
