import type { ReactNode } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { getDashboardData, requireLocalSession } from "@/lib/auth/private-data";

export const dynamic = "force-dynamic";

export default async function PrivateLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [session, dashboard] = await Promise.all([
    requireLocalSession(),
    getDashboardData(),
  ]);
  return (
    <AppShell
      userId={session.userId}
      courses={dashboard.courses.map((course) => ({
        id: course.id,
        name: course.name,
        shortName: course.shortName,
      }))}
    >
      {children}
    </AppShell>
  );
}
