import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  ASK_SOURCE_SEARCH_THRESHOLD,
  beginAskSourcesDraft,
  commitAskSourcesDraft,
  filterAskSources,
  formatAskSourceSelection,
  resetAskSourcesToAuto,
} from "@/components/study/ask-source-state";
import { AskSourceControl } from "@/components/study/ask-source-control";
import type { StudyMaterialSource } from "@/lib/ai/study-sources";

const sources: StudyMaterialSource[] = [
  {
    id: "source:1:file:10:0",
    title: "Demanda Agregada.pdf",
    section: "Unidad IV",
    type: "file",
  },
  {
    id: "source:1:module:11",
    title: "Trabajo Práctico 3",
    section: "Unidad IV",
    type: "assignment",
  },
];

describe("Ask Course source presentation state", () => {
  it("formats AUTO and STRICT labels without exposing technical IDs", () => {
    expect(formatAskSourceSelection(0)).toEqual({
      label: "Automático",
      detail: "Buscar en la materia",
    });
    expect(formatAskSourceSelection(1)).toEqual({
      label: "1 fuente",
      detail: "Solo esta fuente",
    });
    expect(formatAskSourceSelection(3)).toEqual({
      label: "3 fuentes",
      detail: "Solo estas fuentes",
    });
  });

  it("filters only local source metadata", () => {
    expect(
      filterAskSources(sources, "demanda").map((source) => source.id),
    ).toEqual(["source:1:file:10:0"]);
    expect(filterAskSources(sources, "unidad iv")).toHaveLength(2);
    expect(filterAskSources(sources, "source:1:file")).toHaveLength(0);
    expect(ASK_SOURCE_SEARCH_THRESHOLD).toBe(8);
  });

  it("resets any draft selection to AUTO without mutating the active set", () => {
    const active = new Set(["source:1:file:10:0"]);
    const reset = resetAskSourcesToAuto();

    expect(reset).toEqual(new Set());
    expect(active).toEqual(new Set(["source:1:file:10:0"]));
  });

  it("keeps Cancel isolated and commits only on Apply", () => {
    const active = new Set(["source:1:file:10:0"]);
    const draft = beginAskSourcesDraft(active);
    draft.add("source:1:module:11");

    expect(active).toEqual(new Set(["source:1:file:10:0"]));
    expect(commitAskSourcesDraft(draft)).toEqual(
      new Set(["source:1:file:10:0", "source:1:module:11"]),
    );
  });

  it("renders the compact control with AUTO and STRICT states", () => {
    const autoMarkup = renderToStaticMarkup(
      createElement(AskSourceControl, {
        selectedCount: 0,
        open: false,
        onOpen: () => undefined,
      }),
    );
    const strictMarkup = renderToStaticMarkup(
      createElement(AskSourceControl, {
        selectedCount: 2,
        open: false,
        onOpen: () => undefined,
      }),
    );

    expect(autoMarkup).toContain("Automático");
    expect(autoMarkup).toContain("Buscar en la materia");
    expect(strictMarkup).toContain("2 fuentes");
    expect(strictMarkup).toContain("Solo estas fuentes");
  });
});
