"use client";

import { RefreshCw, WifiOff } from "lucide-react";

import { GlassButton } from "@/components/glass/glass-button";

export default function PrivateError({ reset }: { reset: () => void }) {
  return (
    <div className="error-state" role="alert">
      <span className="error-state__icon" aria-hidden="true">
        <WifiOff size={24} />
      </span>
      <h1>No pudimos conectarnos con UCASAL</h1>
      <p>
        Revisá tu conexión o esperá un momento antes de intentar nuevamente.
      </p>
      <GlassButton onClick={reset}>
        <RefreshCw size={18} aria-hidden="true" />
        Reintentar
      </GlassButton>
    </div>
  );
}
