import { cache } from "react";
import { redirect } from "next/navigation";

import { readSessionCookie } from "@/lib/auth/cookies";
import { getUserCourses } from "@/lib/moodle/courses";
import { getUpcomingEvents } from "@/lib/moodle/calendar";
import { MoodleError } from "@/lib/moodle/errors";
import { getNotifications } from "@/lib/moodle/notifications";
import { getSiteInfo } from "@/lib/moodle/site";
import type {
  AcademicEvent,
  AcademicNotification,
  AuthenticatedData,
  UserProfile,
} from "@/lib/moodle/types";

export const requireLocalSession = cache(async () => {
  const session = await readSessionCookie();
  if (!session) {
    redirect("/login");
  }
  return session;
});

function redirectIfTokenExpired(error: unknown): void {
  if (error instanceof MoodleError && error.code === "INVALID_TOKEN") {
    redirect("/api/auth/session-expired");
  }
}

export const getDashboardData = cache(async (): Promise<AuthenticatedData> => {
  const session = await requireLocalSession();
  let result: AuthenticatedData | undefined;
  let failure: unknown;

  try {
    const [user, courses] = await Promise.all([
      getSiteInfo(session.moodleToken),
      getUserCourses(session.moodleToken, session.userId),
    ]);
    result = { user, courses };
  } catch (error) {
    failure = error;
  }

  if (failure) {
    redirectIfTokenExpired(failure);
    throw failure;
  }

  if (!result) {
    throw new Error("Authenticated data was not loaded");
  }
  return result;
});

export const getProfileData = cache(async (): Promise<UserProfile> => {
  const session = await requireLocalSession();
  let user: UserProfile | undefined;
  let failure: unknown;

  try {
    user = await getSiteInfo(session.moodleToken);
  } catch (error) {
    failure = error;
  }

  if (failure) {
    redirectIfTokenExpired(failure);
    throw failure;
  }

  if (!user) {
    throw new Error("User profile was not loaded");
  }
  return user;
});

export type AcademicOverviewData = {
  events: AcademicEvent[];
  notifications: AcademicNotification[];
  eventsAvailable: boolean;
  notificationsAvailable: boolean;
};

export const getAcademicOverviewData = cache(
  async (): Promise<AcademicOverviewData> => {
    const session = await requireLocalSession();
    const [eventsResult, notificationsResult] = await Promise.allSettled([
      getUpcomingEvents(session.moodleToken, session.userId),
      getNotifications(session.moodleToken, session.userId),
    ]);

    if (eventsResult.status === "rejected") {
      redirectIfTokenExpired(eventsResult.reason);
    }
    if (notificationsResult.status === "rejected") {
      redirectIfTokenExpired(notificationsResult.reason);
    }

    return {
      events: eventsResult.status === "fulfilled" ? eventsResult.value : [],
      notifications:
        notificationsResult.status === "fulfilled"
          ? notificationsResult.value
          : [],
      eventsAvailable: eventsResult.status === "fulfilled",
      notificationsAvailable: notificationsResult.status === "fulfilled",
    };
  },
);
