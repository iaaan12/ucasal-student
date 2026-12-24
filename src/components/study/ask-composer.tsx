"use client";

import { ArrowUp, LoaderCircle } from "lucide-react";
import { useEffect, useRef } from "react";

export function AskComposer({
  question,
  loading,
  disabled,
  onChange,
  onSubmit,
}: {
  question: string;
  loading: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 132)}px`;
  }, [question]);

  return (
    <div className="course-chat__composer">
      <textarea
        ref={textareaRef}
        value={question}
        rows={1}
        maxLength={1_500}
        placeholder="Preguntá sobre la materia…"
        aria-label="Pregunta sobre la materia"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            onSubmit();
          }
        }}
      />
      <button
        type="button"
        aria-label="Enviar pregunta"
        disabled={disabled || loading || question.trim().length < 3}
        onClick={onSubmit}
      >
        {loading ? (
          <LoaderCircle className="spin" size={18} aria-hidden="true" />
        ) : (
          <ArrowUp size={19} aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
