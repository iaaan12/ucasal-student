import { RefreshCw, WifiOff } from "lucide-react";
import Link from "next/link";

import { AppMark } from "@/components/brand/app-mark";
import { GlassSurface } from "@/components/glass/glass-surface";

export default function OfflinePage() {
  return (
    <main className="offline-page">
      <GlassSurface className="offline-card" elevated>
        <AppMark compact />
        <span className="offline-card__icon" aria-hidden="true">
          <WifiOff size={22} />
        </span>
        <p className="eyebrow">Sin conexión</p>
        <h1>El campus está fuera de alcance.</h1>
        <p>
          Necesitás conexión para actualizar tus materias. Cuando vuelvas a
          estar online, abrí la app nuevamente.
        </p>
        <Link className="glass-button glass-button--primary" href="/">
          <RefreshCw size={18} aria-hidden="true" />
          Reintentar
        </Link>
      </GlassSurface>
    </main>
  );
}
