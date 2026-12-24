"use client";

import { Bell, BellOff } from "lucide-react";
import { useEffect, useState } from "react";

type PermissionState = NotificationPermission | "unsupported";

function readPermission(): PermissionState {
  return "Notification" in window ? Notification.permission : "unsupported";
}

export function NotificationPermission() {
  const [permission, setPermission] = useState<PermissionState>("default");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() =>
      setPermission(readPermission()),
    );
    return () => window.cancelAnimationFrame(frame);
  }, []);

  async function requestPermission(): Promise<void> {
    if (!("Notification" in window)) {
      setPermission("unsupported");
      return;
    }
    const next = await Notification.requestPermission();
    setPermission(next);
  }

  const label =
    permission === "granted"
      ? "Activadas"
      : permission === "denied"
        ? "Bloqueadas"
        : permission === "unsupported"
          ? "No disponibles en este navegador"
          : "No configuradas";

  return (
    <div className="notification-permission">
      {permission === "denied" || permission === "unsupported" ? (
        <BellOff size={19} aria-hidden="true" />
      ) : (
        <Bell size={19} aria-hidden="true" />
      )}
      <span>
        <small>Notificaciones del dispositivo</small>
        <strong>{label}</strong>
      </span>
      {permission === "default" ? (
        <button type="button" onClick={() => void requestPermission()}>
          Activar notificaciones
        </button>
      ) : null}
    </div>
  );
}
