"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { GlassButton } from "@/components/glass/glass-button";
import { clearAcademicUserData } from "@/lib/storage/academic-store";

export function LogoutButton({ userId }: { userId: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function logout(): Promise<void> {
    if (busy) {
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await clearAcademicUserData(userId);
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error("LOGOUT_FAILED");
      }

      router.replace("/login");
      router.refresh();
    } catch {
      setError(
        "No pudimos cerrar la sesión. Revisá tu conexión e intentá otra vez.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="logout-action">
      <GlassButton
        tone="danger"
        className="logout-button"
        onClick={logout}
        disabled={busy}
      >
        <LogOut size={18} aria-hidden="true" />
        {busy ? "Cerrando sesión" : "Cerrar sesión"}
      </GlassButton>
      {error ? (
        <p className="logout-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
