import { AcademicUpdatesView } from "@/components/updates/academic-updates-view";
import { requireLocalSession } from "@/lib/auth/private-data";

export default async function AcademicUpdatesPage() {
  const session = await requireLocalSession();

  return (
    <div className="updates-page page-enter">
      <header className="page-heading">
        <p className="eyebrow">Cambios reales detectados</p>
        <h1>Novedades</h1>
        <p>
          Diferencias estructuradas entre la última sincronización y el estado
          actual de Moodle.
        </p>
      </header>
      <AcademicUpdatesView userId={session.userId} />
    </div>
  );
}
