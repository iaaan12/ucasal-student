"use client";

import {
  BellRing,
  CalendarClock,
  CalendarPlus,
  ClipboardCheck,
  Eye,
  FilePlus2,
  FileX2,
  MessageCircle,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { filterVisibleCourseScoped } from "@/lib/academic/course-visibility";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";
import { resolveAcademicDestination } from "@/lib/academic/routing";
import {
  readAcademicUpdates,
  seeAcademicUpdate,
} from "@/lib/academic/update-store";
import {
  groupAcademicUpdateDay,
  type AcademicUpdate,
  type AcademicUpdateDay,
  type AcademicUpdateType,
} from "@/lib/academic/updates";

const timeZone = "America/Argentina/Salta";

const groupLabels: Record<AcademicUpdateDay, string> = {
  today: "Hoy",
  yesterday: "Ayer",
  earlier: "Anteriores",
};

const updateIcon: Record<AcademicUpdateType, typeof Sparkles> = {
  new_module: Sparkles,
  new_file: FilePlus2,
  new_assignment: ClipboardCheck,
  new_quiz: ClipboardCheck,
  new_forum: MessageCircle,
  new_forum_post: MessageCircle,
  due_date_changed: CalendarClock,
  calendar_event_added: CalendarPlus,
  calendar_event_changed: CalendarClock,
  moodle_notification: BellRing,
  module_removed: FileX2,
  availability_changed: RefreshCw,
  other: Sparkles,
};

function updateTime(timestamp: number): string {
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(timestamp));
}

export function AcademicUpdatesView({ userId }: { userId: number }) {
  const [updates, setUpdates] = useState<AcademicUpdate[]>([]);
  const [loaded, setLoaded] = useState(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const { preferences } = useHiddenCoursePreferences(userId);

  useEffect(() => {
    let active = true;
    let channel: BroadcastChannel | undefined;

    void readAcademicUpdates(userId).then((stored) => {
      if (!active) return;
      setUpdates(stored);
      setLoaded(true);
    });

    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel(`ucasal:user:${userId}:sync`);
      channelRef.current = channel;
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!event.data || typeof event.data !== "object") return;
        const data = event.data as {
          type?: string;
          updates?: AcademicUpdate[];
        };
        if (data.type === "academic-updates" && Array.isArray(data.updates)) {
          setUpdates(data.updates);
          setLoaded(true);
        }
      };
    }

    return () => {
      active = false;
      channel?.close();
      channelRef.current = null;
    };
  }, [userId]);

  const visibleUpdates = useMemo(
    () => filterVisibleCourseScoped(updates, preferences, userId),
    [preferences, updates, userId],
  );
  const grouped = useMemo(() => {
    const result = new Map<AcademicUpdateDay, AcademicUpdate[]>();
    visibleUpdates.forEach((update) => {
      const group = groupAcademicUpdateDay(update.detectedAt);
      const list = result.get(group) ?? [];
      list.push(update);
      result.set(group, list);
    });
    return result;
  }, [visibleUpdates]);

  async function markSeen(update: AcademicUpdate): Promise<void> {
    if (update.seen) return;
    const next = await seeAcademicUpdate(userId, update.id);
    setUpdates(next);
    channelRef.current?.postMessage({
      type: "academic-updates",
      updates: next,
    });
  }

  if (loaded && !visibleUpdates.length) {
    return (
      <EmptyState
        title="Todavía no hay cambios detectados"
        description="Las novedades aparecerán cuando la sincronización encuentre diferencias reales en Moodle."
      />
    );
  }

  return (
    <div className="updates-timeline" aria-live="polite">
      {!loaded ? <p className="updates-loading">Cargando novedades…</p> : null}
      {(["today", "yesterday", "earlier"] as const).map((group) => {
        const items = grouped.get(group);
        if (!items?.length) return null;
        return (
          <section className="updates-group" key={group}>
            <h2>{groupLabels[group]}</h2>
            <div className="updates-group__items">
              {items.map((update) => {
                const Icon = updateIcon[update.type];
                const destination = resolveAcademicDestination({
                  url: update.url,
                  courseId: update.courseId,
                });
                const content = (
                  <>
                    <span className="update-item__icon" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <span className="update-item__body">
                      <span className="update-item__meta">
                        {update.courseName ?? "Campus UCASAL"}
                      </span>
                      <strong>{update.title}</strong>
                      {update.description ? (
                        <span>{update.description}</span>
                      ) : null}
                      <time
                        dateTime={new Date(update.detectedAt).toISOString()}
                      >
                        {updateTime(update.detectedAt)}
                      </time>
                    </span>
                    {!update.seen ? (
                      <span
                        className="update-item__unseen"
                        aria-label="No vista"
                      />
                    ) : null}
                  </>
                );
                return destination ? (
                  <a
                    className={`update-item${update.seen ? " is-seen" : ""}`}
                    href={destination.href}
                    target={destination.target}
                    rel={destination.rel}
                    key={update.id}
                    onClick={() => void markSeen(update)}
                  >
                    {content}
                  </a>
                ) : (
                  <button
                    type="button"
                    className={`update-item${update.seen ? " is-seen" : ""}`}
                    key={update.id}
                    onClick={() => void markSeen(update)}
                  >
                    {content}
                    {update.seen ? <Eye size={15} aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
