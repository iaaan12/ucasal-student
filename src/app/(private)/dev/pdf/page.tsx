import { notFound } from "next/navigation";

import { PdfDiagnosticView } from "@/components/dev/pdf-diagnostic-view";
import { getDashboardData, requireLocalSession } from "@/lib/auth/private-data";

export const dynamic = "force-dynamic";

export default async function PdfDiagnosticPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  const [session, dashboard] = await Promise.all([
    requireLocalSession(),
    getDashboardData(),
  ]);
  return (
    <PdfDiagnosticView
      userId={session.userId}
      courses={dashboard.courses.map((course) => ({
        id: course.id,
        name: course.name,
      }))}
    />
  );
}
