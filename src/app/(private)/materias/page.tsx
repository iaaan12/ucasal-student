import { CourseSearch } from "@/components/courses/course-search";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { getDashboardData } from "@/lib/auth/private-data";
import { requireLocalSession } from "@/lib/auth/private-data";
import { HiddenCoursesPanel } from "@/components/courses/course-visibility";

export const metadata = { title: "Materias" };

export default async function CoursesPage() {
  const [{ courses }, session] = await Promise.all([
    getDashboardData(),
    requireLocalSession(),
  ]);

  return (
    <div className="page-stack page-enter">
      <PageHeader
        eyebrow="Campus"
        title="Materias"
        description={
          courses.length
            ? `${courses.length} ${courses.length === 1 ? "materia matriculada" : "materias matriculadas"}`
            : "Tus cursos del campus"
        }
      />

      {courses.length ? (
        <CourseSearch courses={courses} userId={session.userId} />
      ) : (
        <EmptyState
          title="No hay materias para mostrar"
          description="El campus no devolvió cursos matriculados para esta cuenta."
        />
      )}
      <HiddenCoursesPanel userId={session.userId} courses={courses} />
    </div>
  );
}
