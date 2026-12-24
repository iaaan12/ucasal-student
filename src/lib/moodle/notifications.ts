import { getMoodleBaseUrl } from "@/lib/config/server";
import { normalizeNotifications } from "@/lib/moodle/academic";
import type { MoodleClient } from "@/lib/moodle/client";
import { moodleNotificationsResponseSchema } from "@/lib/moodle/schemas";
import { z } from "zod";
import { getMoodleClient } from "@/lib/moodle/server-client";
import type { AcademicNotification } from "@/lib/moodle/types";

const NOTIFICATION_LIMIT = 50;

export async function getRawNotifications(
  token: string,
  userId: number,
  client: MoodleClient = getMoodleClient(),
) {
  return client.call(
    token,
    "message_popup_get_popup_notifications",
    {
      useridto: userId,
      newestfirst: true,
      limit: NOTIFICATION_LIMIT,
      offset: 0,
    },
    moodleNotificationsResponseSchema,
  );
}

export async function getNotifications(
  token: string,
  userId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<AcademicNotification[]> {
  const raw = await getRawNotifications(token, userId, client);
  return normalizeNotifications(raw, getMoodleBaseUrl());
}

export async function markNotificationRead(
  token: string,
  notificationId: number,
  client: MoodleClient = getMoodleClient(),
): Promise<void> {
  await client.call(
    token,
    "core_message_mark_notification_read",
    { notificationid: notificationId },
    z.looseObject({}),
  );
}
