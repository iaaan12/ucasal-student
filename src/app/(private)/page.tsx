import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { buildPendingItems } from "@/lib/academic/pending";
import { DashboardCourseList } from "@/components/courses/dashboard-course-list";
import { DashboardAcademic } from "@/components/dashboard/dashboard-academic";
import { EmptyState } from "@/components/ui/empty-state";
import { DashboardUpdatesPreview } from "@/components/updates/dashboard-updates-preview";
import {
  getAcademicOverviewData,
  getDashboardData,
} from "@/lib/auth/private-data";

const timeZone = "America/Argentina/Salta";

export default async function DashboardPage() {
  const [{ user, courses }, academic] = await Promise.all([
    getDashboardData(),
    getAcademicOverviewData(),
  ]);
  const now = new Date();
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hour12: false,
      timeZone,
    }).format(now),
  );
  const greeting =
    hour < 12 ? "Buenos días" : hour < 20 ? "Buenas tardes" : "Buenas noches";
  const dateLabel = new Intl.DateTimeFormat("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone,
  }).format(now);
  const firstName = user.firstName ?? user.fullName;
  const pendingItems = buildPendingItems(academic.events, now);

  return (
    <div className="dashboard-page page-enter">
      <header className="dashboard-heading">
        <p className="dashboard-date">{dateLabel}</p>
        <h1>
          {greeting}, <span>{firstName}</span>
        </h1>
      </header>

      <DashboardAcademic
        userId={user.id}
        events={academic.events}
        pendingItems={pendingItems}
        nowIso={now.toISOString()}
      />

      <DashboardUpdatesPreview userId={user.id} />

      <section className="content-section" aria-labelledby="courses-title">
        <div className="section-heading">
          <h2 id="courses-title">Tus materias</h2>
          {courses.length > 4 ? (
            <Link href="/materias">
              Ver todas <ArrowRight size={16} aria-hidden="true" />
            </Link>
          ) : null}
        </div>

        {courses.length ? (
          <DashboardCourseList userId={user.id} courses={courses} />
        ) : (
          <EmptyState
            title="Todavía no aparecen materias"
            description="El campus no devolvió cursos matriculados para esta cuenta."
          />
        )}
      </section>
    </div>
  );
}
