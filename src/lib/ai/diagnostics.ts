import { createHash } from "node:crypto";

import { chunkText } from "@/lib/ai/summarize";

export type DiagnosticChunk = {
  id: string;
  userId: number;
  courseId: number;
  moduleId: number;
  fileId: string;
  chunkIndex: number;
  chars: number;
  text: string;
};

export type DiagnosticTextStatus = "OK" | "SCANNED_OR_NO_TEXT";

const diagnosticStopWords = new Set([
  "para",
  "como",
  "desde",
  "entre",
  "sobre",
  "este",
  "esta",
  "material",
  "contenido",
]);

export function classifyDiagnosticText(
  characters: number,
  threshold = 20,
): DiagnosticTextStatus {
  return characters >= threshold ? "OK" : "SCANNED_OR_NO_TEXT";
}

export function buildDiagnosticChunks(input: {
  text: string;
  userId: number;
  courseId: number;
  moduleId: number;
  fileId: string;
  maxCharacters: number;
}): DiagnosticChunk[] {
  return chunkText(input.text, input.maxCharacters).map((text, chunkIndex) => ({
    id: `${input.fileId}:chunk:${chunkIndex}`,
    userId: input.userId,
    courseId: input.courseId,
    moduleId: input.moduleId,
    fileId: input.fileId,
    chunkIndex,
    chars: text.length,
    text,
  }));
}

export function buildPdfDiagnosticCacheKey(input: {
  userId: number;
  courseId: number;
  fileId: string;
  contentHash: string;
}): string {
  return `ucasal:user:${input.userId}:pdf-text:${input.courseId}:${encodeURIComponent(input.fileId)}:${input.contentHash}`;
}

export function hashPdfBytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function chooseDiagnosticTerm(text: string): string | undefined {
  const counts = new Map<string, number>();
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es-AR")
    .replace(/[^\p{Letter}\p{Number}\s]/gu, " ")
    .split(/\s+/u)
    .filter((word) => word.length >= 4 && !diagnosticStopWords.has(word))
    .forEach((word) => counts.set(word, (counts.get(word) ?? 0) + 1));

  return Array.from(counts.entries()).sort(
    ([leftWord, leftCount], [rightWord, rightCount]) =>
      rightCount - leftCount ||
      rightWord.length - leftWord.length ||
      leftWord.localeCompare(rightWord, "es-AR"),
  )[0]?.[0];
}
