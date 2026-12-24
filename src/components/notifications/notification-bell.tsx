"use client";

import { Bell, BellRing, Check, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { GlassSheet } from "@/components/glass/glass-sheet";
import {
  readAcademicUpdates,
  recordAcademicUpdates,
} from "@/lib/academic/update-store";
import {
  detectNotificationUpdates,
  type AcademicUpdate,
} from "@/lib/academic/updates";
import type { AcademicNotification } from "@/lib/moodle/types";
import { filterVisibleCourseScoped } from "@/lib/academic/course-visibility";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";
import { MoodleHtml } from "@/components/moodle/moodle-html";
import {
  getAcademicSnapshot,
  putAcademicSnapshot,
} from "@/lib/storage/academic-store";
import {
  DEFAULT_NOTIFICATION_INTERVAL_MS,
  dedupeSnapshotItems,
  nextBackoffDelay,
} from "@/lib/sync/live-academic-sync";

type NotificationBellProps = {
  userId: number;
};

type NotificationResponse = {
  available?: boolean;
  notifications?: AcademicNotification[];
};

function seenKey(userId: number): string {
  return `ucasal:user:${userId}:notifications:seen`;
}

function readSeenIds(userId: number): Set<string> {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(seenKey(userId)) ?? "[]",
    );
    return Array.isArray(parsed)
      ? new Set(
          parsed.filter((value): value is string => typeof value === "string"),
        )
      : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenIds(userId: number, ids: Set<string>): void {
  try {
    localStorage.setItem(
      seenKey(userId),
      JSON.stringify(Array.from(ids).slice(-200)),
    );
  } catch {
    // Local notification state is optional.
  }
}

function notificationDate(value: string): string {
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Argentina/Salta",
  }).format(new Date(value));
}

export function NotificationBell({ userId }: NotificationBellProps) {
  const router = useRouter();
  const [notifications, setNotifications] = useState<AcademicNotification[]>(
    [],
  );
  const [academicUpdates, setAcademicUpdates] = useState<AcademicUpdate[]>([]);
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const inFlight = useRef(false);
  const knownIds = useRef<Set<string> | null>(null);
  const knownUpdateIds = useRef<Set<string> | null>(null);
  const notifiedIds = useRef<Set<string>>(new Set());
  const syncChannel = useRef<BroadcastChannel | null>(null);
  const { preferences, loaded: visibilityLoaded } =
    useHiddenCoursePreferences(userId);

  const fetchNotifications = useCallback(async (): Promise<
    "success" | "skipped" | "failure"
  > => {
    if (!visibilityLoaded) return "skipped";
    if (
      inFlight.current ||
      document.visibilityState === "hidden" ||
      !navigator.onLine
    ) {
      return "skipped";
    }
    inFlight.current = true;
    try {
      const previousSnapshot = await getAcademicSnapshot<
        AcademicNotification[]
      >(userId, "notifications");
      const response = await fetch("/api/notifications", {
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        setAvailable(response.status !== 501);
        return "failure";
      }
      const payload = (await response.json()) as NotificationResponse;
      const next = dedupeSnapshotItems(payload.notifications ?? []);
      const seen = readSeenIds(userId);
      const firstSnapshot = knownIds.current === null;
      const visibleNext = filterVisibleCourseScoped(next, preferences, userId);
      const previousVisible = previousSnapshot
        ? filterVisibleCourseScoped(previousSnapshot, preferences, userId)
        : null;
      const newNotifications = firstSnapshot
        ? []
        : visibleNext.filter(
            (notification) => !knownIds.current?.has(notification.id),
          );
      knownIds.current = new Set(next.map((notification) => notification.id));
      setAvailable(payload.available !== false);
      setNotifications(
        visibleNext.map((notification) => ({
          ...notification,
          seenLocally: seen.has(notification.id),
        })),
      );
      await putAcademicSnapshot(userId, "notifications", visibleNext);
      if (previousVisible) {
        const detected = detectNotificationUpdates({
          userId,
          previous: previousVisible,
          current: visibleNext,
          detectedAt: Date.now(),
        });
        if (detected.length) {
          const updates = await recordAcademicUpdates(userId, detected);
          syncChannel.current?.postMessage({
            type: "academic-updates",
            updates,
          });
        }
      }
      syncChannel.current?.postMessage({
        type: "notifications",
        notifications: visibleNext,
      });

      if (newNotifications.length) {
        const newest = newNotifications[0];
        setToast(newest.title);
        window.setTimeout(() => setToast(null), 4_500);
        if (
          "Notification" in window &&
          Notification.permission === "granted" &&
          !notifiedIds.current.has(newest.id)
        ) {
          notifiedIds.current.add(newest.id);
          try {
            new Notification(newest.title, {
              body: newest.courseName ?? "Nueva novedad de UCASAL",
            });
          } catch {
            // Browser notification construction is optional.
          }
        }
      }
      return "success";
    } catch {
      const snapshot = await getAcademicSnapshot<AcademicNotification[]>(
        userId,
        "notifications",
      );
      if (snapshot?.length) {
        setNotifications(
          filterVisibleCourseScoped(snapshot, preferences, userId).map(
            (notification) => ({
              ...notification,
              seenLocally: true,
            }),
          ),
        );
      }
      return "failure";
    } finally {
      inFlight.current = false;
    }
  }, [preferences, userId, visibilityLoaded]);

  useEffect(() => {
    let pollTimer: number | undefined;
    let failureCount = 0;
    let stopped = false;

    if ("BroadcastChannel" in window) {
      syncChannel.current = new BroadcastChannel(`ucasal:user:${userId}:sync`);
      syncChannel.current.onmessage = (event: MessageEvent<unknown>) => {
        if (!event.data || typeof event.data !== "object") return;
        const data = event.data as {
          type?: string;
          notifications?: AcademicNotification[];
          updates?: AcademicUpdate[];
        };
        if (data.type === "logout") {
          router.replace("/login");
        }
        if (
          data.type === "notifications" &&
          Array.isArray(data.notifications)
        ) {
          const seen = readSeenIds(userId);
          setNotifications(
            filterVisibleCourseScoped(
              dedupeSnapshotItems(data.notifications),
              preferences,
              userId,
            ).map((notification) => ({
              ...notification,
              seenLocally: seen.has(notification.id),
            })),
          );
        }
        if (data.type === "academic-updates" && Array.isArray(data.updates)) {
          const newlyDetected =
            knownUpdateIds.current === null
              ? []
              : data.updates.filter(
                  (update) => !knownUpdateIds.current?.has(update.id),
                );
          knownUpdateIds.current = new Set(
            data.updates.map((update) => update.id),
          );
          setAcademicUpdates(
            filterVisibleCourseScoped(data.updates, preferences, userId),
          );
          const newest = newlyDetected[0];
          if (newest) {
            setToast(newest.description ?? newest.title);
            window.setTimeout(() => setToast(null), 4_500);
            if (
              "Notification" in window &&
              Notification.permission === "granted" &&
              !notifiedIds.current.has(newest.id)
            ) {
              notifiedIds.current.add(newest.id);
              try {
                new Notification(newest.title, {
                  body: newest.courseName ?? newest.description,
                });
              } catch {
                // Browser notification construction is optional.
              }
            }
          }
        }
      };
    }
    void readAcademicUpdates(userId).then((stored) => {
      knownUpdateIds.current = new Set(stored.map((update) => update.id));
      setAcademicUpdates(stored);
    });
    const schedulePoll = (delay: number) => {
      if (stopped) return;
      pollTimer = window.setTimeout(async () => {
        if (stopped) return;
        const result = await fetchNotifications();
        if (result === "success") {
          failureCount = 0;
        } else if (result === "skipped") {
          schedulePoll(DEFAULT_NOTIFICATION_INTERVAL_MS);
          return;
        } else {
          failureCount += 1;
        }
        schedulePoll(
          nextBackoffDelay(failureCount, DEFAULT_NOTIFICATION_INTERVAL_MS),
        );
      }, delay);
    };

    const initialFrame = window.requestAnimationFrame(() => {
      void fetchNotifications();
      schedulePoll(DEFAULT_NOTIFICATION_INTERVAL_MS);
    });
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void fetchNotifications();
    };
    const refreshWhenOnline = () => void fetchNotifications();
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("online", refreshWhenOnline);
    return () => {
      window.cancelAnimationFrame(initialFrame);
      stopped = true;
      if (pollTimer !== undefined) window.clearTimeout(pollTimer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("online", refreshWhenOnline);
      syncChannel.current?.close();
      syncChannel.current = null;
    };
  }, [fetchNotifications, preferences, router, userId]);

  async function markAsSeen(notification: AcademicNotification): Promise<void> {
    const seen = readSeenIds(userId);
    seen.add(notification.id);
    saveSeenIds(userId, seen);
    setNotifications((current) =>
      current.map((item) =>
        item.id === notification.id ? { ...item, seenLocally: true } : item,
      ),
    );

    if (notification.read) {
      return;
    }

    try {
      await fetch(
        `/api/notifications/${encodeURIComponent(notification.id)}/read`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        },
      );
    } catch {
      // seenLocally remains true even if Moodle cannot update readOnMoodle.
    }
  }

  const moodleUnreadCount = notifications.filter(
    (notification) => !notification.read && !notification.seenLocally,
  ).length;
  const detectedUnreadCount = academicUpdates.filter(
    (update) => !update.seen && update.type !== "moodle_notification",
  ).length;
  const unreadCount = moodleUnreadCount + detectedUnreadCount;

  return (
    <>
      <button
        type="button"
        className="notification-bell"
        aria-label={
          unreadCount ? `${unreadCount} novedades sin leer` : "Novedades"
        }
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {unreadCount ? (
          <BellRing size={20} aria-hidden="true" />
        ) : (
          <Bell size={20} aria-hidden="true" />
        )}
        {unreadCount ? (
          <span className="notification-bell__badge">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        ) : null}
      </button>

      {toast ? (
        <button
          type="button"
          className="academic-toast"
          onClick={() => setOpen(true)}
        >
          <BellRing size={16} aria-hidden="true" />
          <span>{toast}</span>
        </button>
      ) : null}

      {open ? (
        <div className="notification-overlay" role="presentation">
          <button
            className="notification-overlay__backdrop"
            type="button"
            aria-label="Cerrar novedades"
            onClick={() => setOpen(false)}
          />
          <GlassSheet className="notification-sheet" aria-label="Novedades">
            <div className="notification-sheet__header">
              <div>
                <p className="eyebrow">Campus UCASAL</p>
                <h2>Novedades</h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar novedades"
              >
                <X size={19} aria-hidden="true" />
              </button>
            </div>
            <Link
              className="notification-sheet__updates-link"
              href="/novedades"
              onClick={() => setOpen(false)}
            >
              <span>Ver todas las novedades detectadas</span>
              {detectedUnreadCount ? (
                <strong>{detectedUnreadCount} nuevas</strong>
              ) : null}
            </Link>
            {!available ? (
              <p className="notification-sheet__empty">
                Moodle no tiene disponible el servicio de notificaciones para
                esta cuenta.
              </p>
            ) : notifications.length ? (
              <div className="notification-list">
                {notifications.map((notification) => (
                  <article
                    className={`notification-item${notification.read || notification.seenLocally ? " is-read" : ""}`}
                    key={notification.id}
                  >
                    <div className="notification-item__body">
                      <strong>{notification.title}</strong>
                      {notification.courseName ? (
                        <small>{notification.courseName}</small>
                      ) : null}
                      {notification.message ? (
                        <MoodleHtml html={notification.message} />
                      ) : null}
                      <time dateTime={notification.createdAt}>
                        {notificationDate(notification.createdAt)}
                      </time>
                    </div>
                    {!notification.read && !notification.seenLocally ? (
                      <button
                        type="button"
                        className="notification-item__read"
                        onClick={() => void markAsSeen(notification)}
                        aria-label={`Marcar ${notification.title} como vista`}
                      >
                        <Check size={17} aria-hidden="true" />
                      </button>
                    ) : null}
                  </article>
                ))}
              </div>
            ) : (
              <p className="notification-sheet__empty">
                No hay novedades nuevas.
              </p>
            )}
          </GlassSheet>
        </div>
      ) : null}
    </>
  );
}
