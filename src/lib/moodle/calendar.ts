import { getMoodleBaseUrl } from "@/lib/config/server";
import type { MoodleClient } from "@/lib/moodle/client";
import { getUserCourses } from "@/lib/moodle/courses";
import { normalizeCalendarEvents } from "@/lib/moodle/academic";
import { moodleCalendarResponseSchema } from "@/lib/moodle/schemas";
import { getMoodleClient } from "@/lib/moodle/server-client";
import type { AcademicEvent } from "@/lib/moodle/types";

export async function getRawUpcomingEvents(
  token: string,
  userId: number,
  client: MoodleClient = getMoodleClient(),
) {
  const courses = await getUserCourses(token, userId, client);
  const timestart = Math.floor(Date.now() / 1_000);
  return client.call(
    token,
    "core_calendar_get_calendar_events",
    {
      events: { courseids: courses.map((course) => course.id) },
      options: {
        userevents: true,
        siteevents: true,
        timestart,
        timeend: 0,
        ignorehidden: true,
      },
    },
    moodleCalendarResponseSchema,
  );
}

export async function getUpcomingEvents(
  token: string,
  userId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<AcademicEvent[]> {
  const raw = await getRawUpcomingEvents(token, userId, client);
  return normalizeCalendarEvents(raw, getMoodleBaseUrl());
}
