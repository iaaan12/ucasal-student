import { createHash } from "node:crypto";

import { createAIProvider } from "@/lib/ai/provider";
import { getAiConfig } from "@/lib/config/server";
import { summaryInputSchema, studySummarySchema } from "@/lib/ai/schemas";
import type { StudySummary, SummaryInput, SummarySource } from "@/lib/ai/types";

export const SUMMARY_CHUNK_SIZE = 12_000;

export function cleanStudyText(value: string): string {
  return value
    .replace(/<[^>]*>/gu, " ")
    .replace(/&nbsp;/gu, " ")
    .replace(/&amp;/gu, "&")
    .replace(/\s+/gu, " ")
    .trim();
}

export function chunkText(
  value: string,
  maxLength = SUMMARY_CHUNK_SIZE,
): string[] {
  const text = cleanStudyText(value);
  if (!text) return [];
  const chunks: string[] = [];
  for (let start = 0; start < text.length; start += maxLength) {
    chunks.push(text.slice(start, start + maxLength));
  }
  return chunks;
}

export function contentHash(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

function mergeSummaries(
  title: string,
  summaries: StudySummary[],
  sourceCount: number,
): StudySummary {
  return {
    title,
    overview: summaries
      .map((summary) => summary.overview)
      .join(" ")
      .slice(0, 4_000),
    keyConcepts: summaries
      .flatMap((summary) => summary.keyConcepts)
      .slice(0, 20),
    importantPoints: summaries
      .flatMap((summary) => summary.importantPoints)
      .slice(0, 30),
    importantRelations: summaries
      .flatMap((summary) => summary.importantRelations ?? [])
      .slice(0, 20),
    possibleQuestions: summaries
      .flatMap((summary) => summary.possibleQuestions ?? [])
      .slice(0, 20),
    sourceCount,
  };
}

export async function summarizeWithAI(
  input: SummaryInput,
): Promise<StudySummary> {
  const parsed = summaryInputSchema.parse(input);
  const config = getAiConfig();
  const provider = createAIProvider();
  const chunks = parsed.sources.flatMap((source) =>
    chunkText(source.text, config.maxChunkChars).map(
      (text, index) =>
        ({
          ...source,
          id: `${source.id}:${index}`,
          text,
        }) satisfies SummarySource,
    ),
  );
  if (!chunks.length) throw new Error("EMPTY_SUMMARY_INPUT");

  const summaries: StudySummary[] = [];
  for (const chunk of chunks) {
    summaries.push(
      await provider.summarize({ title: parsed.title, sources: [chunk] }),
    );
  }
  if (summaries.length === 1) {
    return studySummarySchema.parse({
      ...summaries[0],
      sourceCount: parsed.sources.length,
    });
  }

  const merged = mergeSummaries(parsed.title, summaries, parsed.sources.length);
  return studySummarySchema.parse(merged);
}
