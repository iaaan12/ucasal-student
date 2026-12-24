"use client";

import {
  BookOpen,
  Check,
  CircleHelp,
  ClipboardCheck,
  FileText,
  Folder,
  Layers3,
  Link2,
  Search,
  X,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  ASK_SOURCE_SEARCH_THRESHOLD,
  beginAskSourcesDraft,
  commitAskSourcesDraft,
  filterAskSources,
} from "@/components/study/ask-source-state";
import type { StudyMaterialSource } from "@/lib/ai/study-sources";

function sourceLabel(source: StudyMaterialSource): string {
  if (source.type === "file")
    return source.title.toLocaleLowerCase("es-AR").endsWith(".pdf")
      ? "PDF"
      : "Archivo";
  if (source.type === "assignment") return "Tarea";
  if (source.type === "section") return "Unidad";
  if (source.type === "summary") return "Resumen";
  return "Material";
}

function SourceIcon({ source }: { source: StudyMaterialSource }) {
  const Icon =
    source.type === "file"
      ? FileText
      : source.type === "assignment"
        ? ClipboardCheck
        : source.type === "section"
          ? BookOpen
          : source.type === "summary"
            ? Layers3
            : source.url?.includes("/mod/url/")
              ? Link2
              : source.url?.includes("/mod/folder/")
                ? Folder
                : CircleHelp;
  return <Icon size={17} aria-hidden="true" />;
}

export function AskSourceSheet({
  open,
  sources,
  selectedIds,
  onApply,
  onCancel,
}: {
  open: boolean;
  sources: readonly StudyMaterialSource[];
  selectedIds: ReadonlySet<string>;
  onApply: (ids: Set<string>) => void;
  onCancel: () => void;
}) {
  const [draftSelectedIds, setDraftSelectedIds] = useState<Set<string>>(() =>
    beginAskSourcesDraft(selectedIds),
  );
  const [query, setQuery] = useState("");
  const titleId = useId();
  const descriptionId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const filteredSources = useMemo(
    () => filterAskSources(sources, query),
    [query, sources],
  );

  useEffect(() => {
    if (!open) return;
    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() =>
      closeButtonRef.current?.focus(),
    );
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = document.querySelector<HTMLElement>(
        "[data-ask-source-dialog]",
      );
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocusedRef.current?.focus();
    };
  }, [onCancel, open]);

  if (!open || typeof document === "undefined") return null;

  function toggleSource(id: string): void {
    setDraftSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function apply(): void {
    onApply(commitAskSourcesDraft(draftSelectedIds));
  }

  return createPortal(
    <div className="ask-source-sheet" data-ask-source-dialog-root>
      <button
        type="button"
        className="ask-source-sheet__backdrop"
        aria-label="Cerrar fuentes"
        onClick={onCancel}
      />
      <section
        className="ask-source-sheet__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        data-ask-source-dialog
      >
        <div className="ask-source-sheet__handle" aria-hidden="true" />
        <header className="ask-source-sheet__header">
          <div>
            <p className="eyebrow">Preguntar</p>
            <h2 id={titleId}>Fuentes</h2>
            <p id={descriptionId}>Elegí cómo buscar la información.</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="ask-source-sheet__close"
            aria-label="Cancelar selección de fuentes"
            onClick={onCancel}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="ask-source-sheet__scroll">
          <label className="ask-source-option ask-source-option--auto">
            <input
              type="radio"
              name="ask-source-mode"
              checked={draftSelectedIds.size === 0}
              onChange={() => setDraftSelectedIds(new Set())}
            />
            <span className="ask-source-option__indicator" aria-hidden="true">
              {draftSelectedIds.size === 0 ? <Check size={14} /> : null}
            </span>
            <span className="ask-source-option__copy">
              <strong>Automático</strong>
              <small>Buscar en la materia</small>
            </span>
          </label>

          <div className="ask-source-sheet__divider" />
          <div className="ask-source-sheet__section-heading">
            <div>
              <strong>Selección manual</strong>
              <small>
                {draftSelectedIds.size
                  ? "Solo usaré las fuentes seleccionadas."
                  : "Elegí fuentes específicas si querés acotar la respuesta."}
              </small>
            </div>
            {draftSelectedIds.size ? (
              <button
                type="button"
                className="ask-source-sheet__clear"
                onClick={() => setDraftSelectedIds(new Set())}
              >
                Usar automático
              </button>
            ) : null}
          </div>

          {sources.length > ASK_SOURCE_SEARCH_THRESHOLD ? (
            <label className="ask-source-sheet__search">
              <Search size={16} aria-hidden="true" />
              <span className="sr-only">Buscar fuentes</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar fuentes…"
                autoComplete="off"
              />
            </label>
          ) : null}

          <div className="ask-source-list">
            {filteredSources.length ? (
              filteredSources.map((source) => (
                <label
                  className="ask-source-row"
                  key={source.id}
                  title={source.title}
                >
                  <input
                    type="checkbox"
                    checked={draftSelectedIds.has(source.id)}
                    onChange={() => toggleSource(source.id)}
                  />
                  <span className="ask-source-row__check" aria-hidden="true">
                    {draftSelectedIds.has(source.id) ? (
                      <Check size={13} />
                    ) : null}
                  </span>
                  <span className="ask-source-row__icon" aria-hidden="true">
                    <SourceIcon source={source} />
                  </span>
                  <span className="ask-source-row__copy">
                    <strong>{source.title}</strong>
                    <small>
                      {sourceLabel(source)}
                      {source.section ? ` · ${source.section}` : ""}
                    </small>
                  </span>
                </label>
              ))
            ) : (
              <p className="ask-source-sheet__empty">
                No encontramos fuentes con ese nombre.
              </p>
            )}
          </div>
        </div>

        <footer className="ask-source-sheet__actions">
          <button
            type="button"
            className="ask-source-sheet__cancel"
            onClick={onCancel}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="ask-source-sheet__apply"
            onClick={apply}
          >
            Aplicar
          </button>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
