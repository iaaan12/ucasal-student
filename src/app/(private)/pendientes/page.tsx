import { PendingView } from "@/components/pending/pending-view";
import { buildPendingItems } from "@/lib/academic/pending";
import {
  getAcademicOverviewData,
  requireLocalSession,
} from "@/lib/auth/private-data";

export default async function PendingPage() {
  const [session, academic] = await Promise.all([
    requireLocalSession(),
    getAcademicOverviewData(),
  ]);
  const now = new Date();
  const items = buildPendingItems(academic.events, now);

  return (
    <div className="pending-page page-enter">
      <header className="page-heading">
        <p className="eyebrow">Fechas reales de Moodle</p>
        <h1>Pendientes</h1>
        <p>
          Entregas, evaluaciones y eventos ordenados por prioridad temporal.
        </p>
      </header>
      <PendingView
        initialItems={items}
        userId={session.userId}
        nowIso={now.toISOString()}
      />
    </div>
  );
}
