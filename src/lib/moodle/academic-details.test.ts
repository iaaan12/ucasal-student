import { describe, expect, it, vi } from "vitest";

import {
  getRawForumDiscussionPosts,
  getRawForumDiscussions,
  getRawNotificationCount,
  getRawQuizAttempts,
  normalizeModuleRecords,
  normalizeQuizzes,
} from "@/lib/moodle/academic-details";

describe("Moodle module response wrappers", () => {
  it("normalizes plural and nested course wrappers for resources and folders", () => {
    expect(
      normalizeModuleRecords(
        { resources: [{ id: 1, name: "PDF" }] },
        "resource",
      ),
    ).toEqual([
      expect.objectContaining({ id: 1, name: "PDF", type: "resource" }),
    ]);
    expect(
      normalizeModuleRecords(
        { courses: [{ id: 1844, folders: [{ id: 2, name: "Material" }] }] },
        "folder",
      ),
    ).toEqual([
      expect.objectContaining({
        id: 2,
        name: "Material",
        type: "folder",
        courseId: 1844,
      }),
    ]);
  });

  it("keeps quiz records when Moodle nests them under courses", () => {
    expect(
      normalizeQuizzes({
        courses: [{ id: 1844, quizzes: [{ id: 8, name: "Parcial" }] }],
      }),
    ).toEqual([
      expect.objectContaining({ id: 8, name: "Parcial", courseId: 1844 }),
    ]);
  });

  it("uses forum instance ids and Moodle 4.5 parameter names", async () => {
    const call = vi.fn().mockResolvedValue({ discussions: [] });
    await getRawForumDiscussions("token", 77, { call } as never);
    expect(call).toHaveBeenCalledWith(
      "token",
      "mod_forum_get_forum_discussions",
      { forumid: 77, page: 0, perpage: 20, sortorder: -1, groupid: 0 },
      expect.anything(),
    );

    await getRawForumDiscussionPosts("token", 88, { call } as never);
    expect(call).toHaveBeenCalledWith(
      "token",
      "mod_forum_get_discussion_posts",
      {
        discussionid: 88,
        sortby: "timemodified",
        sortdirection: "DESC",
        includeinlineattachments: false,
      },
      expect.anything(),
    );
  });

  it("passes the real user id to the notification count endpoint", async () => {
    const call = vi.fn().mockResolvedValue(0);
    await getRawNotificationCount("token", 42, { call } as never);
    expect(call).toHaveBeenCalledWith(
      "token",
      "message_popup_get_unread_popup_notification_count",
      { useridto: 42 },
      expect.anything(),
    );
  });

  it("uses quiz instance ids for read-only quiz details", async () => {
    const call = vi.fn().mockResolvedValue({ attempts: [] });
    await getRawQuizAttempts("token", 55, 42, { call } as never);
    expect(call).toHaveBeenCalledWith(
      "token",
      "mod_quiz_get_user_attempts",
      {
        quizid: 55,
        userid: 42,
        status: "finished",
        includepreviews: false,
      },
      expect.anything(),
    );
  });
});
