import type { ReactNode } from "react";

import { GlassNavigation } from "@/components/navigation/glass-navigation";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { GlobalSearch } from "@/components/search/global-search";
import { OfflineStatus } from "@/components/offline/offline-status";
import { AcademicCourseSync } from "@/components/sync/academic-course-sync";

export function AppShell({
  children,
  userId,
  courses,
}: {
  children: ReactNode;
  userId: number;
  courses: Array<{ id: number; name: string; shortName?: string }>;
}) {
  return (
    <div className="app-shell">
      <AcademicCourseSync userId={userId} courses={courses} />
      <GlassNavigation />
      <main className="app-content" id="main-content">
        <OfflineStatus />
        <div className="app-content__tools">
          <GlobalSearch userId={userId} courses={courses} />
          <NotificationBell userId={userId} />
        </div>
        <div className="app-content__inner">{children}</div>
      </main>
    </div>
  );
}
