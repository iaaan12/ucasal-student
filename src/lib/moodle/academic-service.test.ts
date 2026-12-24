import { describe, expect, it, vi } from "vitest";

import { getUpcomingEvents } from "@/lib/moodle/calendar";
import { getNotifications } from "@/lib/moodle/notifications";

describe("academic Moodle services", () => {
  it("uses core_calendar_get_calendar_events with enrolled course ids", async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce([{ id: 1844, fullname: "Microeconomía" }])
      .mockResolvedValueOnce({ events: [] });

    await expect(
      getUpcomingEvents("token", 42, { call } as never),
    ).resolves.toEqual([]);
    expect(call).toHaveBeenCalledWith(
      "token",
      "core_enrol_get_users_courses",
      { userid: 42, returnusercount: 0 },
      expect.anything(),
    );
    expect(call).toHaveBeenCalledWith(
      "token",
      "core_calendar_get_calendar_events",
      {
        events: { courseids: [1844] },
        options: expect.objectContaining({
          userevents: true,
          siteevents: true,
          timeend: 0,
          ignorehidden: true,
        }),
      },
      expect.anything(),
    );
  });

  it("uses Moodle popup notifications and returns normalized data", async () => {
    const call = vi.fn().mockResolvedValue({ notifications: [] });

    await expect(
      getNotifications("token", 42, { call } as never),
    ).resolves.toEqual([]);
    expect(call).toHaveBeenCalledWith(
      "token",
      "message_popup_get_popup_notifications",
      { useridto: 42, newestfirst: true, limit: 50, offset: 0 },
      expect.anything(),
    );
  });
});
