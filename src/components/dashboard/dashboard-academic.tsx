"use client";

import { CalendarClock, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { GlassSurface } from "@/components/glass/glass-surface";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";
import { filterVisibleCourseScoped } from "@/lib/academic/course-visibility";
import {
  groupPendingDate,
  selectDashboardPending,
  type PendingItem,
} from "@/lib/academic/pending";
import { groupAcademicDate } from "@/lib/moodle/academic";
import type { AcademicEvent } from "@/lib/moodle/types";

const timeZone = "America/Argentina/Salta";

export function DashboardAcademic({
  userId,
  events,
  pendingItems,
  nowIso,
}: {
  userId: number;
  events: AcademicEvent[];
  pendingItems: PendingItem[];
  nowIso: string;
}) {
  const { preferences } = useHiddenCoursePreferences(userId);
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const visiblePending = useMemo(
    () => filterVisibleCourseScoped(pendingItems, preferences, userId),
    [pendingItems, preferences, userId],
  );
  const visibleEvents = useMemo(
    () => filterVisibleCourseScoped(events, preferences, userId),
    [events, preferences, userId],
  );
  const nextPending = selectDashboardPending(visiblePending, now);
  const nextPendingGroup = nextPending
    ? groupPendingDate(nextPending.dueAt, now)
    : undefined;
  const todayEvents = visibleEvents.filter(
    (event) => groupAcademicDate(event.startAt, now) === "today",
  );

  return (
    <>
      <section
        className="dashboard-priority"
        aria-labelledby="next-event-title"
      >
        <div className="section-heading">
          <h2 id="next-event-title">Próximo</h2>
          <Link href="/pendientes">Ver pendientes</Link>
        </div>
        <GlassSurface className="next-event-card" elevated>
          {nextPending ? (
            <>
              <p className="eyebrow">
                {nextPendingGroup === "overdue"
                  ? "Vencido"
                  : nextPendingGroup === "today"
                    ? "Vence hoy"
                    : nextPendingGroup === "tomorrow"
                      ? "Vence mañana"
                      : "Próxima fecha"}
              </p>
              <h2>{nextPending.title}</h2>
              <p>{nextPending.courseName}</p>
              {nextPending.dueAt ? (
                <time dateTime={nextPending.dueAt}>
                  {new Intl.DateTimeFormat("es-AR", {
                    weekday: "long",
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone,
                  }).format(new Date(nextPending.dueAt))}
                </time>
              ) : null}
            </>
          ) : (
            <div className="dashboard-calm-state">
              <CheckCircle2 size={23} aria-hidden="true" />
              <div>
                <h2>Todo al día</h2>
                <p>No tenés entregas próximas informadas por Moodle.</p>
              </div>
            </div>
          )}
        </GlassSurface>
      </section>

      {todayEvents.length ? (
        <section className="dashboard-today" aria-labelledby="today-title">
          <div className="section-heading">
            <h2 id="today-title">Hoy</h2>
            <Link href="/agenda">Ver agenda</Link>
          </div>
          <div className="dashboard-today__list">
            {todayEvents.slice(0, 4).map((event) => (
              <article key={event.id}>
                <CalendarClock size={17} aria-hidden="true" />
                <time dateTime={event.startAt}>
                  {new Intl.DateTimeFormat("es-AR", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone,
                  }).format(new Date(event.startAt))}
                </time>
                <div>
                  <strong>{event.title}</strong>
                  <span>{event.courseName ?? "Campus UCASAL"}</span>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
