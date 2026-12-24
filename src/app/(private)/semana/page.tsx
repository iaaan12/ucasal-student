import { WeekPlanner } from "@/components/study/week-planner";
import { requireLocalSession } from "@/lib/auth/private-data";

export default async function WeekPage() {
  const session = await requireLocalSession();
  return (
    <div className="week-page page-enter">
      <header className="page-heading">
        <p className="eyebrow">Organización académica</p>
        <h1>Preparar mi semana</h1>
        <p>
          Prioridades basadas únicamente en fechas y pendientes reales de
          Moodle.
        </p>
      </header>
      <WeekPlanner userId={session.userId} />
    </div>
  );
}
