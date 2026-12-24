import type { StudyMaterialSource } from "@/lib/ai/study-sources";

export const ASK_SOURCE_SEARCH_THRESHOLD = 8;

export type AskSourceSelectionSummary = {
  label: string;
  detail: string;
};

function normalizeSourceSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es-AR")
    .trim();
}

export function formatAskSourceSelection(
  selectedCount: number,
): AskSourceSelectionSummary {
  if (selectedCount === 0) {
    return { label: "Automático", detail: "Buscar en la materia" };
  }
  return {
    label: `${selectedCount} ${selectedCount === 1 ? "fuente" : "fuentes"}`,
    detail: selectedCount === 1 ? "Solo esta fuente" : "Solo estas fuentes",
  };
}

export function filterAskSources(
  sources: readonly StudyMaterialSource[],
  query: string,
): StudyMaterialSource[] {
  const normalizedQuery = normalizeSourceSearchText(query);
  if (!normalizedQuery) return [...sources];
  return sources.filter((source) =>
    normalizeSourceSearchText(
      `${source.title} ${source.section ?? ""} ${source.type}`,
    ).includes(normalizedQuery),
  );
}

export function resetAskSourcesToAuto(): Set<string> {
  return new Set<string>();
}

export function beginAskSourcesDraft(
  activeSelectedIds: ReadonlySet<string>,
): Set<string> {
  return new Set(activeSelectedIds);
}

export function commitAskSourcesDraft(
  draftSelectedIds: ReadonlySet<string>,
): Set<string> {
  return new Set(draftSelectedIds);
}
