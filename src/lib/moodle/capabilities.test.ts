import { describe, expect, it } from "vitest";

import {
  CAPABILITY_STATUS_LABEL,
  MOODLE_DIAGNOSTIC_FUNCTIONS,
  type MoodleCapabilityResult,
} from "@/lib/moodle/capabilities";

describe("Moodle capability registry", () => {
  it("keeps empty responses distinct from unsupported and forbidden states", () => {
    const results: MoodleCapabilityResult[] = [
      {
        functionName: "fn-empty",
        category: "academic",
        status: "empty",
        itemCount: 0,
      },
      {
        functionName: "fn-unsupported",
        category: "academic",
        status: "unsupported",
      },
      {
        functionName: "fn-forbidden",
        category: "academic",
        status: "forbidden",
      },
    ];

    expect(
      results.map((result) => CAPABILITY_STATUS_LABEL[result.status]),
    ).toEqual(["EMPTY BUT SUPPORTED", "UNSUPPORTED", "FORBIDDEN"]);
  });

  it("registers the read-only audit functions centrally", () => {
    expect(MOODLE_DIAGNOSTIC_FUNCTIONS.map((item) => item.name)).toEqual(
      expect.arrayContaining([
        "mod_assign_get_assignments",
        "mod_quiz_get_quizzes_by_courses",
        "mod_forum_get_forums_by_courses",
        "gradereport_user_get_grade_items",
        "core_calendar_get_calendar_events",
        "message_popup_get_unread_popup_notification_count",
      ]),
    );
  });
});
