"use client";

import { Check, LoaderCircle, LockKeyhole, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { GlassButton } from "@/components/glass/glass-button";
import { GlassSurface } from "@/components/glass/glass-surface";

type LoginState =
  | { status: "idle"; message?: string }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success" };

export function LoginForm({
  sessionExpired = false,
}: {
  sessionExpired?: boolean;
}) {
  const router = useRouter();
  const [state, setState] = useState<LoginState>(
    sessionExpired
      ? {
          status: "idle",
          message: "Tu sesión del campus terminó. Iniciá sesión nuevamente.",
        }
      : { status: "idle" },
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.status === "loading") {
      return;
    }

    const form = event.currentTarget;
    const formData = new FormData(form);
    setState({ status: "loading" });

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: formData.get("username"),
          password: formData.get("password"),
        }),
      });
      const payload: unknown = await response.json().catch(() => null);
      const message =
        typeof payload === "object" &&
        payload !== null &&
        "error" in payload &&
        typeof payload.error === "string"
          ? payload.error
          : "No pudimos conectarnos con UCASAL. Intentá nuevamente.";

      if (!response.ok) {
        setState({ status: "error", message });
        return;
      }

      setState({ status: "success" });
      form.reset();
      router.replace("/");
      router.refresh();
    } catch {
      setState({
        status: "error",
        message: "No pudimos conectarnos con UCASAL. Intentá nuevamente.",
      });
    }
  }

  const busy = state.status === "loading" || state.status === "success";

  return (
    <GlassSurface className="login-panel" elevated>
      <form onSubmit={handleSubmit} noValidate>
        <div className="field-group">
          <label htmlFor="username">Usuario</label>
          <div className="text-field">
            <UserRound size={19} aria-hidden="true" />
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              maxLength={254}
              disabled={busy}
            />
          </div>
        </div>

        <div className="field-group">
          <label htmlFor="password">Contraseña</label>
          <div className="text-field">
            <LockKeyhole size={19} aria-hidden="true" />
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              maxLength={512}
              disabled={busy}
            />
          </div>
        </div>

        <div className="login-feedback" aria-live="polite">
          {state.status === "error" ? (
            <p className="form-error">{state.message}</p>
          ) : state.status === "idle" && state.message ? (
            <p className="form-notice">{state.message}</p>
          ) : null}
        </div>

        <GlassButton type="submit" disabled={busy} className="login-submit">
          {state.status === "loading" ? (
            <>
              <LoaderCircle
                className="button-loader"
                size={18}
                aria-hidden="true"
              />
              Conectando con el campus
            </>
          ) : state.status === "success" ? (
            <>
              <Check size={18} aria-hidden="true" />
              Conectado
            </>
          ) : (
            "Continuar"
          )}
        </GlassButton>
      </form>

      <p className="login-security-copy">
        Tus credenciales se utilizan únicamente para autenticarte con el campus.
        No almacenamos tu contraseña.
      </p>
    </GlassSurface>
  );
}
