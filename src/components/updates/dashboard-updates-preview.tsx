"use client";

import { ArrowRight, BellRing } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { readAcademicUpdates } from "@/lib/academic/update-store";
import type { AcademicUpdate } from "@/lib/academic/updates";
import { filterVisibleCourseScoped } from "@/lib/academic/course-visibility";
import { useHiddenCoursePreferences } from "@/components/courses/course-visibility";
import { resolveAcademicDestination } from "@/lib/academic/routing";

export function DashboardUpdatesPreview({ userId }: { userId: number }) {
  const [updates, setUpdates] = useState<AcademicUpdate[]>([]);
  const { preferences } = useHiddenCoursePreferences(userId);

  useEffect(() => {
    let active = true;
    let channel: BroadcastChannel | undefined;
    void readAcademicUpdates(userId).then((stored) => {
      if (active) setUpdates(stored);
    });
    if ("BroadcastChannel" in window) {
      channel = new BroadcastChannel(`ucasal:user:${userId}:sync`);
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!event.data || typeof event.data !== "object") return;
        const data = event.data as {
          type?: string;
          updates?: AcademicUpdate[];
        };
        if (data.type === "academic-updates" && Array.isArray(data.updates)) {
          setUpdates(data.updates);
        }
      };
    }
    return () => {
      active = false;
      channel?.close();
    };
  }, [userId]);

  const visibleUpdates = filterVisibleCourseScoped(
    updates,
    preferences,
    userId,
  );
  const unseen = visibleUpdates.filter((update) => !update.seen);
  if (!visibleUpdates.length) return null;

  return (
    <section
      className="dashboard-priority dashboard-updates"
      aria-labelledby="dashboard-updates-title"
    >
      <div className="section-heading">
        <h2 id="dashboard-updates-title">Novedades</h2>
        <Link href="/novedades">
          Ver todas <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <div className="dashboard-updates__summary">
        <span className="dashboard-updates__icon" aria-hidden="true">
          <BellRing size={18} />
        </span>
        <strong>{unseen.length ? `${unseen.length} nuevas` : "Al día"}</strong>
      </div>
      <div className="dashboard-updates__list">
        {(unseen.length ? unseen : visibleUpdates).slice(0, 2).map((update) => {
          const destination = resolveAcademicDestination({
            url: update.url,
            courseId: update.courseId,
            fallback: "/novedades",
          });
          if (!destination) return null;
          return (
            <Link
              href={destination.href}
              target={destination.target}
              rel={destination.rel}
              key={update.id}
            >
              <span>{update.courseName ?? "Campus UCASAL"}</span>
              <strong>{update.description ?? update.title}</strong>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
