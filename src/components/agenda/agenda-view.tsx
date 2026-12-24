"use client";

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ExternalLink,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { ACADEMIC_TIME_ZONE, groupAcademicDate } from "@/lib/moodle/academic";
import type { AcademicEvent } from "@/lib/moodle/types";
import {
  getAcademicSnapshot,
  putAcademicSnapshot,
} from "@/lib/storage/academic-store";
import { recordAcademicUpdates } from "@/lib/academic/update-store";
import { detectCalendarUpdates } from "@/lib/academic/updates";
import { DEFAULT_ACADEMIC_INTERVAL_MS } from "@/lib/sync/live-academic-sync";
import { nextBackoffDelay } from "@/lib/sync/live-academic-sync";
import { filterVisibleCourseScoped } from "@/lib/academic/course-visibility";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";
import { resolveAcademicDestination } from "@/lib/academic/routing";

type AgendaViewProps = {
  events: AcademicEvent[];
  userId?: number;
};

type ViewMode = "agenda" | "calendar";

const groupLabels = {
  overdue: "Vencido",
  today: "Hoy",
  tomorrow: "Mañana",
  thisWeek: "Esta semana",
  upcoming: "Próximamente",
} as const;

function eventTime(event: AcademicEvent): string {
  return new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: ACADEMIC_TIME_ZONE,
  }).format(new Date(event.startAt));
}

function eventDate(event: AcademicEvent): string {
  return new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: ACADEMIC_TIME_ZONE,
  }).format(new Date(event.startAt));
}

function dateKey(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ACADEMIC_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return [
    parts.find((part) => part.type === "year")?.value,
    parts.find((part) => part.type === "month")?.value,
    parts.find((part) => part.type === "day")?.value,
  ].join("-");
}

function monthLabel(year: number, month: number): string {
  return new Intl.DateTimeFormat("es-AR", {
    month: "long",
    year: "numeric",
    timeZone: ACADEMIC_TIME_ZONE,
  }).format(new Date(Date.UTC(year, month, 15, 12)));
}

function EventRow({ event }: { event: AcademicEvent }) {
  const group = groupAcademicDate(event.startAt);
  const destination = resolveAcademicDestination({
    url: event.url,
    courseId: event.courseId,
  });
  return (
    <article className={`agenda-event agenda-event--${group}`}>
      <div className="agenda-event__time">
        <strong>{eventTime(event)}</strong>
        <Clock3 size={14} aria-hidden="true" />
      </div>
      <div className="agenda-event__body">
        <strong>{event.title}</strong>
        {event.courseName ? <span>{event.courseName}</span> : null}
        <small>{event.type}</small>
      </div>
      {destination ? (
        <a
          className="agenda-event__open"
          href={destination.href}
          target={destination.target}
          rel={destination.rel}
          aria-label={`Abrir ${event.title} en Moodle`}
        >
          <ExternalLink size={17} aria-hidden="true" />
        </a>
      ) : null}
    </article>
  );
}

function CalendarMonth({ events }: AgendaViewProps) {
  const [monthOffset, setMonthOffset] = useState(0);
  const monthDate = useMemo(() => {
    const now = new Date();
    return new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + monthOffset, 15, 12),
    );
  }, [monthOffset]);
  const year = monthDate.getUTCFullYear();
  const month = monthDate.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const weekdayIndex = [
    "Sun",
    "Mon",
    "Tue",
    "Wed",
    "Thu",
    "Fri",
    "Sat",
  ].indexOf(
    new Intl.DateTimeFormat("en-US", {
      timeZone: ACADEMIC_TIME_ZONE,
      weekday: "short",
    }).format(new Date(Date.UTC(year, month, 1, 12))),
  );
  const eventsByDate = new Map<string, AcademicEvent[]>();
  events.forEach((event) => {
    const key = dateKey(event.startAt);
    const list = eventsByDate.get(key) ?? [];
    list.push(event);
    eventsByDate.set(key, list);
  });

  return (
    <div className="calendar-month">
      <div className="calendar-month__toolbar">
        <button
          type="button"
          onClick={() => setMonthOffset((value) => value - 1)}
          aria-label="Mes anterior"
        >
          <ChevronLeft size={19} aria-hidden="true" />
        </button>
        <strong>{monthLabel(year, month)}</strong>
        <button
          type="button"
          onClick={() => setMonthOffset((value) => value + 1)}
          aria-label="Mes siguiente"
        >
          <ChevronRight size={19} aria-hidden="true" />
        </button>
      </div>
      <div className="calendar-month__weekdays" aria-hidden="true">
        {["D", "L", "M", "M", "J", "V", "S"].map((day, index) => (
          <span key={`${day}-${index}`}>{day}</span>
        ))}
      </div>
      <div className="calendar-month__grid">
        {Array.from({ length: weekdayIndex }, (_, index) => (
          <span
            className="calendar-day calendar-day--empty"
            key={`empty-${index}`}
          />
        ))}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = index + 1;
          const key = dateKey(new Date(Date.UTC(year, month, day, 12)));
          const dayEvents = eventsByDate.get(key) ?? [];
          return (
            <div
              className={`calendar-day${dayEvents.length ? " has-events" : ""}`}
              key={key}
            >
              <span>{day}</span>
              {dayEvents.length ? <small>{dayEvents.length}</small> : null}
            </div>
          );
        })}
      </div>
      {events.length ? (
        <div className="calendar-month__events">
          {events
            .filter((event) =>
              dateKey(event.startAt).startsWith(
                `${year}-${String(month + 1).padStart(2, "0")}`,
              ),
            )
            .slice(0, 8)
            .map((event) => (
              <EventRow event={event} key={event.id} />
            ))}
        </div>
      ) : null}
    </div>
  );
}

export function AgendaView({ events: initialEvents, userId }: AgendaViewProps) {
  const router = useRouter();
  const [events, setEvents] = useState(initialEvents);
  const { preferences, loaded: visibilityLoaded } = useHiddenCoursePreferences(
    userId ?? 0,
  );
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const inFlight = useRef(false);

  // The agenda refreshes only while visible and online. Moodle remains the source of truth.
  useEffect(() => {
    if (userId === undefined) return undefined;
    let channel: BroadcastChannel | undefined;
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel(`ucasal:user:${userId}:sync`);
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!event.data || typeof event.data !== "object") return;
        const data = event.data as { type?: string; events?: AcademicEvent[] };
        if (data.type === "logout") router.replace("/login");
        if (data.type === "agenda" && Array.isArray(data.events)) {
          setEvents(data.events);
          setUpdatedAt(new Date());
        }
      };
    }

    const refresh = async (): Promise<"success" | "skipped" | "failure"> => {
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
        const previousSnapshot = await getAcademicSnapshot<AcademicEvent[]>(
          userId,
          "agenda",
        );
        const response = await fetch("/api/calendar/upcoming", {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("AGENDA_UNAVAILABLE");
        const payload = (await response.json()) as { events?: AcademicEvent[] };
        const next = filterVisibleCourseScoped(
          payload.events ?? [],
          preferences,
          userId ?? 0,
        );
        const previousVisible = previousSnapshot
          ? filterVisibleCourseScoped(
              previousSnapshot,
              preferences,
              userId ?? 0,
            )
          : null;
        setEvents(next);
        setUpdatedAt(new Date());
        await putAcademicSnapshot(userId, "agenda", next);
        if (previousVisible) {
          const detected = detectCalendarUpdates({
            userId,
            previous: previousVisible,
            current: next,
            detectedAt: Date.now(),
          });
          if (detected.length) {
            const updates = await recordAcademicUpdates(userId, detected);
            channel?.postMessage({ type: "academic-updates", updates });
          }
        }
        channel?.postMessage({ type: "agenda", events: next });
        return "success";
      } catch {
        const snapshot = await getAcademicSnapshot<AcademicEvent[]>(
          userId,
          "agenda",
        );
        if (snapshot) setEvents(snapshot);
        return "failure";
      } finally {
        inFlight.current = false;
      }
    };

    let pollTimer: number | undefined;
    let failureCount = 0;
    let stopped = false;
    const schedulePoll = (delay: number) => {
      if (stopped) return;
      pollTimer = window.setTimeout(async () => {
        const result = await refresh();
        if (stopped) return;
        if (result === "success") failureCount = 0;
        else if (result === "skipped") {
          schedulePoll(DEFAULT_ACADEMIC_INTERVAL_MS);
          return;
        } else failureCount += 1;
        schedulePoll(
          nextBackoffDelay(failureCount, DEFAULT_ACADEMIC_INTERVAL_MS),
        );
      }, delay);
    };

    const initialFrame = window.requestAnimationFrame(() => {
      void refresh();
      schedulePoll(DEFAULT_ACADEMIC_INTERVAL_MS);
    });
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("online", refreshWhenVisible);
    return () => {
      window.cancelAnimationFrame(initialFrame);
      stopped = true;
      if (pollTimer !== undefined) window.clearTimeout(pollTimer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("online", refreshWhenVisible);
      channel?.close();
    };
  }, [preferences, router, userId, visibilityLoaded]);

  const [view, setView] = useState<ViewMode>("agenda");
  const visibleEvents = useMemo(
    () => filterVisibleCourseScoped(events, preferences, userId ?? 0),
    [events, preferences, userId],
  );
  const grouped = useMemo(() => {
    const groups = new Map<string, AcademicEvent[]>();
    visibleEvents.forEach((event) => {
      const group = groupAcademicDate(event.startAt);
      const list = groups.get(group) ?? [];
      list.push(event);
      groups.set(group, list);
    });
    return groups;
  }, [visibleEvents]);

  return (
    <div className="agenda-view">
      <p className="agenda-updated">
        {updatedAt
          ? `Actualizado a las ${new Intl.DateTimeFormat("es-AR", {
              hour: "2-digit",
              minute: "2-digit",
              timeZone: ACADEMIC_TIME_ZONE,
            }).format(updatedAt)}`
          : "Datos reales de Moodle"}
      </p>
      <div
        className="agenda-view__switcher"
        role="tablist"
        aria-label="Vista de agenda"
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === "agenda"}
          className={view === "agenda" ? "is-selected" : undefined}
          onClick={() => setView("agenda")}
        >
          Agenda
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "calendar"}
          className={view === "calendar" ? "is-selected" : undefined}
          onClick={() => setView("calendar")}
        >
          <CalendarDays size={16} aria-hidden="true" /> Calendario
        </button>
      </div>

      {view === "agenda" ? (
        <div className="agenda-groups">
          {visibleEvents.length ? (
            Array.from(grouped.entries()).map(([group, groupEvents]) => (
              <section className="agenda-group" key={group}>
                <div className="agenda-group__heading">
                  <span>{groupLabels[group as keyof typeof groupLabels]}</span>
                  <small>{eventDate(groupEvents[0])}</small>
                </div>
                {groupEvents.map((event) => (
                  <EventRow event={event} key={event.id} />
                ))}
              </section>
            ))
          ) : (
            <div className="agenda-empty">
              <CalendarDays size={30} aria-hidden="true" />
              <h2>No tenés próximos eventos</h2>
              <p>
                Moodle respondió correctamente, pero todavía no hay fechas
                académicas para mostrar.
              </p>
            </div>
          )}
        </div>
      ) : (
        <CalendarMonth events={visibleEvents} />
      )}
    </div>
  );
}
