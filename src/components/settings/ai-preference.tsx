"use client";

import { Brain } from "lucide-react";
import { useEffect, useState } from "react";

import { readAiPreference, writeAiPreference } from "@/lib/ai/preference";

export function AiPreference({ userId }: { userId: number }) {
  const [enabled, setEnabled] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void readAiPreference(userId).then((value) => {
      setEnabled(value);
      setReady(true);
    });
  }, [userId]);

  async function toggle() {
    const next = !enabled;
    setEnabled(next);
    await writeAiPreference(userId, next);
  }

  return (
    <div className="settings-row ai-preference">
      <Brain size={19} aria-hidden="true" />
      <span>
        <small>Funciones con IA</small>
        <strong>{enabled ? "Activadas" : "Desactivadas"}</strong>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        disabled={!ready}
        className={enabled ? "is-enabled" : undefined}
        onClick={() => void toggle()}
      >
        <span aria-hidden="true" />
        <span className="sr-only">
          {enabled ? "Desactivar IA" : "Activar IA"}
        </span>
      </button>
    </div>
  );
}
