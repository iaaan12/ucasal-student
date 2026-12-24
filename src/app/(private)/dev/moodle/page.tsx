import { notFound, redirect } from "next/navigation";

import { MoodleDiagnosticsView } from "@/components/dev/moodle-diagnostics-view";
import { getDashboardData, requireLocalSession } from "@/lib/auth/private-data";
import { runMoodleCapabilityAudit } from "@/lib/moodle/diagnostic";
import { MoodleError } from "@/lib/moodle/errors";
import type { MoodleAuditReport } from "@/lib/moodle/capabilities";

export const dynamic = "force-dynamic";

export default async function MoodleDiagnosticsPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  const session = await requireLocalSession();
  const dashboard = await getDashboardData();
  let report: MoodleAuditReport;
  try {
    report = await runMoodleCapabilityAudit({
      token: session.moodleToken,
      userId: session.userId,
      userFullName: dashboard.user.fullName,
      courses: dashboard.courses,
    });
  } catch (error) {
    if (error instanceof MoodleError && error.code === "INVALID_TOKEN") {
      redirect("/api/auth/session-expired");
    }
    throw error;
  }
  return <MoodleDiagnosticsView initialReport={report} />;
}
