import { ExternalLink, Mail, School } from "lucide-react";

import { LogoutButton } from "@/components/auth/logout-button";
import { GlassSurface } from "@/components/glass/glass-surface";
import { PageHeader } from "@/components/layout/page-header";
import { ProfileAvatar } from "@/components/profile/profile-avatar";
import { ThemeSelector } from "@/components/settings/theme-selector";
import { NotificationPermission } from "@/components/settings/notification-permission";
import { AiPreference } from "@/components/settings/ai-preference";
import { getProfileData } from "@/lib/auth/private-data";
import { getDashboardData } from "@/lib/auth/private-data";
import { HiddenCoursesPanel } from "@/components/courses/course-visibility";

export const metadata = { title: "Perfil" };

export default async function ProfilePage() {
  const [user, dashboard] = await Promise.all([
    getProfileData(),
    getDashboardData(),
  ]);

  return (
    <div className="page-stack page-enter">
      <PageHeader eyebrow="Tu cuenta" title="Perfil" />

      <GlassSurface className="profile-identity" elevated>
        <ProfileAvatar
          name={user.fullName}
          avatarUrl={user.avatarUrl}
          size={78}
        />
        <div>
          <h2>{user.fullName}</h2>
          <p>{user.siteName}</p>
        </div>
      </GlassSurface>

      <section className="settings-section" aria-labelledby="account-title">
        <h2 id="account-title">Cuenta del campus</h2>
        <div className="settings-list">
          <div className="settings-row">
            <School size={19} aria-hidden="true" />
            <span>
              <small>Campus</small>
              <strong>{user.siteName}</strong>
            </span>
          </div>
          {user.email ? (
            <div className="settings-row">
              <Mail size={19} aria-hidden="true" />
              <span>
                <small>Correo</small>
                <strong>{user.email}</strong>
              </span>
            </div>
          ) : null}
          <a
            className="settings-row settings-row--link"
            href={user.siteUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={19} aria-hidden="true" />
            <span>
              <small>Sitio original</small>
              <strong>Abrir campus Moodle</strong>
            </span>
          </a>
        </div>
      </section>

      <section className="settings-section" aria-labelledby="appearance-title">
        <h2 id="appearance-title">Preferencias</h2>
        <ThemeSelector />
      </section>

      <HiddenCoursesPanel userId={user.id} courses={dashboard.courses} />

      <section
        className="settings-section"
        aria-labelledby="notifications-title"
      >
        <h2 id="notifications-title">Avisos</h2>
        <NotificationPermission />
        <p className="settings-hint">
          Solo se solicitan permisos después de tocar el botón. Los avisos se
          generan localmente mientras la app está abierta.
        </p>
      </section>

      <section className="settings-section" aria-labelledby="ai-title">
        <h2 id="ai-title">Privacidad e IA</h2>
        <div className="settings-list">
          <AiPreference userId={user.id} />
        </div>
        <p className="settings-hint">
          Al desactivarlas no se envían preguntas ni materiales académicos al
          proveedor de IA.
        </p>
      </section>

      <div className="profile-logout">
        <LogoutButton userId={user.id} />
        <p>
          Cerrar sesión elimina la cookie cifrada y los snapshots académicos
          locales.
        </p>
      </div>
    </div>
  );
}
