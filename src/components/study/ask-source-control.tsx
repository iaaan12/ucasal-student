"use client";

import { ChevronRight, SlidersHorizontal } from "lucide-react";

import { formatAskSourceSelection } from "@/components/study/ask-source-state";

export function AskSourceControl({
  selectedCount,
  disabled,
  open,
  onOpen,
}: {
  selectedCount: number;
  disabled?: boolean;
  open: boolean;
  onOpen: () => void;
}) {
  const summary = formatAskSourceSelection(selectedCount);
  return (
    <button
      type="button"
      className="ask-source-control"
      aria-haspopup="dialog"
      aria-expanded={open}
      disabled={disabled}
      onClick={onOpen}
    >
      <span className="ask-source-control__icon" aria-hidden="true">
        <SlidersHorizontal size={16} />
      </span>
      <span className="ask-source-control__copy">
        <span className="ask-source-control__label">Fuentes</span>
        <span className="ask-source-control__value">{summary.label}</span>
        <span className="ask-source-control__detail">{summary.detail}</span>
      </span>
      <ChevronRight size={17} aria-hidden="true" />
    </button>
  );
}
