"use client";

import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Timer,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import {
  groupPendingDate,
  visiblePendingItems,
  type PendingDateGroup,
  type PendingFilter,
  type PendingItem,
} from "@/lib/academic/pending";
import { putAcademicSnapshot } from "@/lib/storage/academic-store";
import { filterVisibleCourseScoped } from "@/lib/academic/course-visibility";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";
import { resolveAcademicDestination } from "@/lib/academic/routing";

const timeZone = "America/Argentina/Salta";

const filters: Array<{ value: PendingFilter; label: string }> = [
  { value: "all", label: "Todo" },
  { value: "assignments", label: "Entregas" },
  { value: "quizzes", label: "Quizzes" },
  { value: "overdue", label: "Vencidos" },
  { value: "completed", label: "Completados" },
];

const groupLabels: Record<PendingDateGroup, string> = {
  overdue: "Vencido",
  today: "Hoy",
  tomorrow: "Mañana",
  thisWeek: "Esta semana",
  upcoming: "Próximamente",
  undated: "Sin fecha",
};

function pendingDate(item: PendingItem): string {
  if (!item.dueAt) return "Sin fecha informada";
  return new Intl.DateTimeFormat("es-AR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(item.dueAt));
}

export function PendingView({
  initialItems,
  userId,
  nowIso,
}: {
  initialItems: PendingItem[];
  userId: number;
  nowIso: string;
}) {
  const [filter, setFilter] = useState<PendingFilter>("all");
  const { preferences } = useHiddenCoursePreferences(userId);
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const visibleInitialItems = useMemo(
    () => filterVisibleCourseScoped(initialItems, preferences, userId),
    [initialItems, preferences, userId],
  );
  const visible = useMemo(
    () => visiblePendingItems(visibleInitialItems, { filter }),
    [filter, visibleInitialItems],
  );
  const grouped = useMemo(() => {
    const result = new Map<PendingDateGroup, PendingItem[]>();
    visible.forEach((item) => {
      const group = groupPendingDate(item.dueAt, now);
      const list = result.get(group) ?? [];
      list.push(item);
      result.set(group, list);
    });
    return result;
  }, [now, visible]);

  useEffect(() => {
    void putAcademicSnapshot(userId, "pending", visibleInitialItems);
  }, [userId, visibleInitialItems]);

  return (
    <div className="pending-view">
      <div className="pending-filters" aria-label="Filtrar pendientes">
        {filters.map((item) => (
          <button
            type="button"
            key={item.value}
            className={filter === item.value ? "is-selected" : undefined}
            aria-pressed={filter === item.value}
            onClick={() => setFilter(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {visible.length ? (
        <div className="pending-groups">
          {(
            [
              "overdue",
              "today",
              "tomorrow",
              "thisWeek",
              "upcoming",
              "undated",
            ] as const
          ).map((group) => {
            const items = grouped.get(group);
            if (!items?.length) return null;
            return (
              <section className="pending-group" key={group}>
                <h2>{groupLabels[group]}</h2>
                <div className="pending-list">
                  {items.map((item) => {
                    const Icon =
                      item.completed || item.submitted
                        ? CheckCircle2
                        : item.type === "assignment"
                          ? ClipboardCheck
                          : item.type === "quiz"
                            ? Timer
                            : CalendarClock;
                    const content = (
                      <>
                        <span className="pending-item__icon" aria-hidden="true">
                          <Icon size={18} />
                        </span>
                        <span className="pending-item__body">
                          <strong>{item.title}</strong>
                          <span>{item.courseName}</span>
                        </span>
                        <time dateTime={item.dueAt}>{pendingDate(item)}</time>
                      </>
                    );
                    const destination = resolveAcademicDestination({
                      url: item.url,
                      courseId: item.courseId,
                    });
                    return destination ? (
                      <a
                        className="pending-item"
                        href={destination.href}
                        target={destination.target}
                        rel={destination.rel}
                        key={item.id}
                      >
                        {content}
                      </a>
                    ) : (
                      <div className="pending-item" key={item.id}>
                        {content}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <EmptyState
          title={filter === "completed" ? "No hay completados" : "Todo al día"}
          description={
            filter === "completed"
              ? "Moodle no confirmó actividades completadas para este filtro."
              : "No hay pendientes reales que coincidan con este filtro."
          }
        />
      )}
    </div>
  );
}
