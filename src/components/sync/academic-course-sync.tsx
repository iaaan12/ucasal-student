"use client";

import { useEffect, useRef } from "react";
import {
  ACADEMIC_SYNC_INTERVAL_MS,
  syncGlobalAcademicState,
} from "@/lib/sync/global-academic-sync";
import {
  filterVisibleCourses,
  readHiddenCoursePreferences,
} from "@/lib/academic/course-visibility";
import { TabLeaderElection } from "@/lib/sync/leader-election";

export function AcademicCourseSync({
  userId,
  courses,
}: {
  userId: number;
  courses: Array<{ id: number; name: string }>;
}) {
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const controller = new AbortController();
    abortRef.current = controller;

    const election = new TabLeaderElection(userId);

    const channel =
      typeof window !== "undefined" && "BroadcastChannel" in window
        ? new BroadcastChannel(`ucasal:user:${userId}:sync`)
        : null;

    async function triggerSync(triggerReason: string, bypassCooldown = false) {
      if (
        cancelled ||
        controller.signal.aborted ||
        document.visibilityState === "hidden" ||
        !navigator.onLine ||
        !courses.length
      ) {
        return;
      }

      // Hard gate: Only the single active TAB LEADER executes scheduled automatic polling.
      // Follower tabs suppress automatic pollers, but continue to allow user-triggered / explicit syncs.
      if (triggerReason === "poll" && !election.isLeader()) {
        return;
      }

      try {
        const hidden = await readHiddenCoursePreferences(userId);
        const activeCourses = filterVisibleCourses(courses, hidden, userId);
        await syncGlobalAcademicState({
          userId,
          courses: activeCourses,
          activeCourseIds: activeCourses.map((course) => course.id),
          trigger: triggerReason,
          bypassCooldown,
          abortSignal: controller.signal,
        });
      } catch {
        // Errors per course are handled gracefully inside global sync engine
      }
    }

    // 1. Immediate Startup Sync
    void triggerSync("startup", false);

    // 2. Visibility Change Listener (Hidden -> Visible)
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void triggerSync("visibility", false);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    // 3. Online Listener (Offline -> Online)
    const handleOnline = () => {
      void triggerSync("online", true);
    };
    if (channel) {
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!event.data || typeof event.data !== "object") return;
        const data = event.data as { type?: string };
        if (data.type === "course-visibility-changed") {
          void triggerSync("course-visibility", true);
        }
      };
    }
    window.addEventListener("online", handleOnline);

    // 4. Polling Schedule (Default 10 minutes)
    function schedulePoll() {
      timer = window.setTimeout(() => {
        void triggerSync("poll", false).finally(() => {
          if (!cancelled && !controller.signal.aborted) {
            schedulePoll();
          }
        });
      }, ACADEMIC_SYNC_INTERVAL_MS);
    }
    schedulePoll();

    return () => {
      cancelled = true;
      controller.abort();
      if (timer) window.clearTimeout(timer);
      document.removeEventListener(
        "removeEventListener",
        handleVisibilityChange,
      );
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleOnline);
      channel?.close();
      election.destroy();
    };
  }, [courses, userId]);

  return null;
}
