"use client";

import { useSyncExternalStore } from "react";

type ThemePreference = "system" | "light" | "dark";

const options: Array<{ value: ThemePreference; label: string }> = [
  { value: "system", label: "Sistema" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Oscuro" },
];

const THEME_EVENT = "ucasal-theme-change";

function subscribeToTheme(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(THEME_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(THEME_EVENT, callback);
  };
}

function getThemeSnapshot(): ThemePreference {
  const stored = window.localStorage.getItem("ucasal-theme");
  return stored === "light" || stored === "dark" ? stored : "system";
}

function getServerThemeSnapshot(): ThemePreference {
  return "system";
}

export function ThemeSelector() {
  const theme = useSyncExternalStore(
    subscribeToTheme,
    getThemeSnapshot,
    getServerThemeSnapshot,
  );

  function selectTheme(nextTheme: ThemePreference): void {
    if (nextTheme === "system") {
      window.localStorage.removeItem("ucasal-theme");
      document.documentElement.removeAttribute("data-theme");
    } else {
      window.localStorage.setItem("ucasal-theme", nextTheme);
      document.documentElement.setAttribute("data-theme", nextTheme);
    }

    window.dispatchEvent(new Event(THEME_EVENT));
  }

  return (
    <fieldset className="theme-control">
      <legend>Apariencia</legend>
      <div className="segmented-control">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={theme === option.value ? "is-selected" : undefined}
            aria-pressed={theme === option.value}
            onClick={() => selectTheme(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
