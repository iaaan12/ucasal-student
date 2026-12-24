import { CalendarDays, ExternalLink } from "lucide-react";
import { redirect } from "next/navigation";

import { AgendaView } from "@/components/agenda/agenda-view";
import { requireLocalSession } from "@/lib/auth/private-data";
import { getUpcomingEvents } from "@/lib/moodle/calendar";
import { MoodleError } from "@/lib/moodle/errors";
import type { AcademicEvent } from "@/lib/moodle/types";

export default async function AgendaPage() {
  const session = await requireLocalSession();
  let events: AcademicEvent[] = [];
  let unavailable: "feature" | "temporary" | null = null;

  try {
    events = await getUpcomingEvents(session.moodleToken, session.userId);
  } catch (error) {
    if (error instanceof MoodleError && error.code === "INVALID_TOKEN") {
      redirect("/api/auth/session-expired");
    }
    unavailable =
      error instanceof MoodleError &&
      (error.code === "FUNCTION_NOT_AVAILABLE" ||
        error.code === "PERMISSION_DENIED")
        ? "feature"
        : "temporary";
  }

  return (
    <div className="agenda-page page-enter">
      <header className="page-header">
        <div>
          <p className="eyebrow">Campus UCASAL</p>
          <h1>Agenda</h1>
          <p className="page-header__description">
            Fechas y eventos que Moodle informó para tu cuenta.
          </p>
        </div>
        <CalendarDays
          size={27}
          aria-hidden="true"
          className="page-header__icon"
        />
      </header>

      {unavailable ? (
        <div className="academic-unavailable">
          <p className="eyebrow">
            {unavailable === "feature"
              ? "Calendario de Moodle"
              : "Conexión con Moodle"}
          </p>
          <h2>
            {unavailable === "feature"
              ? "El calendario no está habilitado para este servicio."
              : "No pudimos consultar el calendario ahora."}
          </h2>
          <p>
            {unavailable === "feature"
              ? "La app no inventa fechas. Podés revisar el calendario directamente en el campus."
              : "Podés reintentar o revisar el calendario directamente en el campus."}
          </p>
          <a
            className="external-campus-link"
            href="https://economia-administracion.campusvirtual.ucasal.edu.ar/calendar/view.php"
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir calendario en Moodle{" "}
            <ExternalLink size={17} aria-hidden="true" />
          </a>
        </div>
      ) : (
        <AgendaView events={events} userId={session.userId} />
      )}
    </div>
  );
}
