import { describe, expect, it } from "vitest";

import { sanitizeWeeklyPlan } from "@/lib/ai/weekly-plan";
import {
  buildWeeklyPlanPrompt,
  WEEKLY_PLAN_SYSTEM_PROMPT,
} from "@/lib/ai/prompts";
import type { PendingItem } from "@/lib/academic/pending";

const pending: PendingItem[] = [
  {
    id: "event:1",
    type: "quiz",
    courseId: 1844,
    courseName: "Microeconomía",
    title: "Quiz Unidad VI",
    dueAt: "2026-08-14T21:00:00.000Z",
    overdue: false,
  },
];

describe("weekly study plan grounding", () => {
  it("builds the plan only from real pending ids and the chosen budget", () => {
    const prompt = buildWeeklyPlanPrompt(pending, 60);

    expect(WEEKLY_PLAN_SYSTEM_PROMPT).toContain("No inventes");
    expect(prompt).toContain("event:1");
    expect(prompt).toContain("60 minutos");
  });

  it("drops invented pending ids and restores authoritative labels", () => {
    const result = sanitizeWeeklyPlan(
      {
        priorities: [
          {
            level: "high",
            pendingIds: ["event:1"],
            title: "Título inventado",
            reason: "Vence pronto.",
            reviewItems: ["Quiz Unidad VI"],
          },
          {
            level: "high",
            pendingIds: ["invented"],
            title: "Actividad falsa",
            reason: "No existe.",
            reviewItems: [],
          },
        ],
        sessions: [
          {
            day: "Miércoles",
            durationMinutes: 60,
            focus: "Quiz Unidad VI",
            pendingIds: ["event:1", "invented"],
          },
        ],
      },
      pending,
      60,
    );

    expect(result.priorities).toEqual([
      expect.objectContaining({
        title: "Quiz Unidad VI",
        courseName: "Microeconomía",
        pendingIds: ["event:1"],
      }),
    ]);
    expect(result.sessions[0]).toMatchObject({
      durationMinutes: 60,
      pendingIds: ["event:1"],
    });
  });
});
