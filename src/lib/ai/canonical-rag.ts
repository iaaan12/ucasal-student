import { extractPdfText, MAX_PDF_BYTES } from "@/lib/pdf/extract";
import {
  retrieveCourseContext,
  type CourseKnowledgeSource,
  type RetrievedCourseSource,
} from "@/lib/ai/retrieval";
import type { CourseSection } from "@/lib/moodle/types";
import {
  findRawCourseFile,
  getRawCourseContents,
} from "@/lib/moodle/course-content";
import { fetchMoodleFileDiagnostics } from "@/lib/moodle/files";
import { getMoodleBaseUrl, getMoodleTimeoutMs } from "@/lib/config/server";
import {
  createAcademicChunkId,
  createAcademicSourceId,
  type AcademicSourceType,
} from "@/lib/ai/source-id";

export {
  createAcademicChunkId,
  createAcademicSourceId,
  type AcademicSourceType,
};

export const AI_MAX_ON_DEMAND_PDFS_PER_QUERY = 3;
export const AI_MAX_ON_DEMAND_TOTAL_PDF_BYTES = 45 * 1024 * 1024;
export const MIN_SUFFICIENT_CONTEXT_CHARS = 100;

export const SERVER_PDF_CACHE_IDLE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const SERVER_PDF_CACHE_MAX_ENTRIES = 100;
export const SERVER_PDF_CACHE_MAX_BYTES = 50 * 1024 * 1024; // 50 MB

export type AcademicTextStatus =
  | "not_loaded"
  | "ready"
  | "no_text"
  | "invalid_pdf"
  | "password_protected"
  | "failed";

export type AcademicSource = {
  id: string;
  userId: number;
  courseId: number;
  sectionId?: number;
  moduleId?: number;
  contentIndex?: number;
  type: AcademicSourceType;
  title: string;
  filename?: string;
  contentHash?: string;
  remoteFingerprint?: string;
  textStatus: AcademicTextStatus;
  textLength?: number;
  modifiedAt?: number;
  url?: string;
};

export type AcademicChunk = {
  id: string;
  sourceId: string;
  userId: number;
  courseId: number;
  sectionId?: number;
  moduleId?: number;
  chunkIndex: number;
  text: string;
  contentHash: string;
  title: string;
  sectionName?: string;
  filename?: string;
  pageStart?: number;
  pageEnd?: number;
};

// In-memory server-side cache map: key (userId:sourceId) -> { source, chunks, fetchedAt, createdAt, lastAccessedAt, approxBytes }
export type CachedSourceData = {
  source: AcademicSource;
  chunks: AcademicChunk[];
  fetchedAt: number;
  createdAt: number;
  lastAccessedAt: number;
  approxBytes: number;
};

const serverPdfCache = new Map<string, CachedSourceData>();

// Single-flight hydration promises map: key (userId:sourceId) -> Promise<CachedSourceData>
const activePdfHydrations = new Map<string, Promise<CachedSourceData>>();

export function _resetPdfCacheForTesting(): void {
  serverPdfCache.clear();
  activePdfHydrations.clear();
}

export function pruneServerPdfCache(
  now = Date.now(),
  maxAgeMs = SERVER_PDF_CACHE_IDLE_TTL_MS,
  maxEntries = SERVER_PDF_CACHE_MAX_ENTRIES,
  maxBytes = SERVER_PDF_CACHE_MAX_BYTES,
): void {
  // 1. Remove expired entries by TTL (except currently in-flight)
  for (const [key, entry] of serverPdfCache.entries()) {
    if (activePdfHydrations.has(key)) continue;
    if (now - entry.lastAccessedAt > maxAgeMs) {
      serverPdfCache.delete(key);
    }
  }

  // 2. Remove oldest entries if exceeding maxEntries or maxBytes (LRU)
  let totalBytes = 0;
  for (const entry of serverPdfCache.values()) {
    totalBytes += entry.approxBytes;
  }

  while (
    (serverPdfCache.size > maxEntries || totalBytes > maxBytes) &&
    serverPdfCache.size > 0
  ) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;

    for (const [key, entry] of serverPdfCache.entries()) {
      if (activePdfHydrations.has(key)) continue;
      if (entry.lastAccessedAt < oldestTime) {
        oldestTime = entry.lastAccessedAt;
        oldestKey = key;
      }
    }

    if (!oldestKey) break; // All remaining entries are active in-flight

    const evicted = serverPdfCache.get(oldestKey);
    if (evicted) {
      totalBytes -= evicted.approxBytes;
      serverPdfCache.delete(oldestKey);
    }
  }
}

/**
 * Break long text into chunks of ~1500 characters with 150 char overlap
 */
export function chunkText(
  text: string,
  maxChunkSize = 1500,
  overlap = 150,
): string[] {
  const normalized = text.replace(/\s+/gu, " ").trim();
  if (normalized.length <= maxChunkSize) {
    return [normalized];
  }

  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = start + maxChunkSize;
    if (end < normalized.length) {
      const spaceIdx = normalized.lastIndexOf(" ", end);
      if (spaceIdx > start + maxChunkSize / 2) {
        end = spaceIdx;
      }
    }
    const chunk = normalized.slice(start, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }
    start = end - overlap;
    if (start >= normalized.length - overlap) break;
  }
  return chunks;
}

/**
 * Hidrata y audita una fuente PDF de forma idempotente con caché por contentHash.
 */
export async function ensureAcademicSourceReady(input: {
  userId: number;
  courseId: number;
  sourceId: string;
  moduleId?: number;
  contentIndex?: number;
  title: string;
  filename?: string;
  fileUrl: string;
  moodleToken: string;
  remoteFingerprint?: string;
}): Promise<CachedSourceData> {
  const cacheKey = `${input.userId}:${input.sourceId}`;

  // 1. Check in-memory cache
  pruneServerPdfCache();

  const cached = serverPdfCache.get(cacheKey);
  if (
    cached &&
    cached.source.remoteFingerprint === input.remoteFingerprint &&
    cached.source.textStatus === "ready"
  ) {
    cached.lastAccessedAt = Date.now();
    return cached;
  }

  // 2. Single-flight lock for parallel requests
  const existingFlight = activePdfHydrations.get(cacheKey);
  if (existingFlight) {
    return existingFlight;
  }

  const hydrationPromise = (async (): Promise<CachedSourceData> => {
    try {
      let targetFileUrl = input.fileUrl;
      if (
        !targetFileUrl.startsWith("http://") &&
        !targetFileUrl.startsWith("https://")
      ) {
        if (input.moduleId !== undefined && input.contentIndex !== undefined) {
          const raw = await getRawCourseContents(
            input.moodleToken,
            input.courseId,
          );
          const found = findRawCourseFile(
            raw,
            input.moduleId,
            input.contentIndex,
          );
          if (found?.fileurl) {
            targetFileUrl = found.fileurl;
          }
        }
      }

      const fetched = await fetchMoodleFileDiagnostics({
        fileUrl: targetFileUrl,
        token: input.moodleToken,
        baseUrl: getMoodleBaseUrl(),
        timeoutMs: getMoodleTimeoutMs(),
        maxBytes: MAX_PDF_BYTES,
      });

      if (fetched.status < 200 || fetched.status >= 300) {
        throw new Error(`HTTP_${fetched.status}`);
      }

      const pdfResult = await extractPdfText(fetched.bytes);
      const contentHash = pdfResult.contentHash;

      // Check if cache matches contentHash
      if (cached && cached.source.contentHash === contentHash) {
        cached.lastAccessedAt = Date.now();
        serverPdfCache.set(cacheKey, cached);
        return cached;
      }

      let textStatus: AcademicTextStatus = "ready";
      if (
        pdfResult.subtype === "PDF_NO_TEXT" ||
        pdfResult.subtype === "PDF_SCANNED_OR_NO_TEXT"
      ) {
        textStatus = "no_text";
      } else if (pdfResult.subtype === "PDF_PASSWORD_PROTECTED") {
        textStatus = "password_protected";
      } else if (pdfResult.subtype === "PDF_INVALID") {
        textStatus = "invalid_pdf";
      }

      const source: AcademicSource = {
        id: input.sourceId,
        userId: input.userId,
        courseId: input.courseId,
        type: "pdf",
        title: input.title,
        filename: input.filename,
        contentHash,
        remoteFingerprint: input.remoteFingerprint,
        textStatus,
        textLength: pdfResult.text.length,
        url: input.fileUrl,
      };

      const rawChunks = textStatus === "ready" ? chunkText(pdfResult.text) : [];
      const chunks: AcademicChunk[] = rawChunks.map((text, chunkIndex) => ({
        id: createAcademicChunkId(input.sourceId, chunkIndex),
        sourceId: input.sourceId,
        userId: input.userId,
        courseId: input.courseId,
        chunkIndex,
        text,
        contentHash,
        title: input.title,
        filename: input.filename,
      }));

      const approxBytes = chunks.reduce((sum, c) => sum + c.text.length, 0);
      const now = Date.now();
      const data: CachedSourceData = {
        source,
        chunks,
        fetchedAt: now,
        createdAt: now,
        lastAccessedAt: now,
        approxBytes,
      };

      pruneServerPdfCache(now);
      serverPdfCache.set(cacheKey, data);
      return data;
    } catch {
      const source: AcademicSource = {
        id: input.sourceId,
        userId: input.userId,
        courseId: input.courseId,
        type: "pdf",
        title: input.title,
        filename: input.filename,
        textStatus: "failed",
        url: input.fileUrl,
      };
      const now = Date.now();
      const failedData: CachedSourceData = {
        source,
        chunks: [],
        fetchedAt: now,
        createdAt: now,
        lastAccessedAt: now,
        approxBytes: 0,
      };
      return failedData;
    } finally {
      activePdfHydrations.delete(cacheKey);
    }
  })();

  activePdfHydrations.set(cacheKey, hydrationPromise);
  return hydrationPromise;
}

export type CandidatePdf = {
  sourceId: string;
  moduleId: number;
  contentIndex: number;
  title: string;
  filename: string;
  sectionName?: string;
  moduleName?: string;
  moduleDescription?: string;
  fileUrl: string;
  remoteFingerprint?: string;
  score: number;
};

/**
 * Metadata candidate ranking for un-hydrated PDFs based on question keywords
 */
export function rankCandidatePdfSources(input: {
  question: string;
  candidates: CandidatePdf[];
}): CandidatePdf[] {
  const queryTerms = input.question
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}\s]/gu, " ")
    .split(/\s+/)
    .filter((term) => term.length >= 3);

  if (!queryTerms.length) return [];

  return input.candidates
    .map((candidate) => {
      const textToSearch = [
        candidate.filename,
        candidate.title,
        candidate.sectionName ?? "",
        candidate.moduleName ?? "",
        candidate.moduleDescription ?? "",
      ]
        .join(" ")
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .toLowerCase();

      let score = 0;
      queryTerms.forEach((term) => {
        if (textToSearch.includes(term)) {
          score += 10;
          if (candidate.filename.toLowerCase().includes(term)) score += 15;
          if (candidate.sectionName?.toLowerCase().includes(term)) score += 10;
        }
      });

      return { ...candidate, score };
    })
    .filter((candidate) => candidate.score > 0)
    .sort((a, b) => b.score - a.score);
}

/**
 * DOS FASES DE RETRIEVAL CON AUTODESCUBRIMIENTO DE PDFS
 */
export async function buildAcademicContextWithDiscovery(input: {
  userId: number;
  courseId: number;
  question: string;
  sections: readonly CourseSection[];
  moodleToken: string;
  explicitSources?: readonly CourseKnowledgeSource[];
  maxCharacters: number;
  maxOnDemandPdfs?: number;
}): Promise<RetrievedCourseSource[]> {
  // If explicit sources are passed by user selection:
  if (input.explicitSources && input.explicitSources.length > 0) {
    return retrieveCourseContext({
      question: input.question,
      sources: input.explicitSources,
      userId: input.userId,
      courseId: input.courseId,
      maxCharacters: input.maxCharacters,
    });
  }

  // PHASE 1: Build available knowledge sources from sections HTML & cached PDF chunks
  const baseKnowledgeSources: CourseKnowledgeSource[] = [];

  // 1a. Section & Module HTML content
  input.sections.forEach((section) => {
    if (section.summary) {
      baseKnowledgeSources.push({
        id: createAcademicSourceId({
          type: "section",
          courseId: input.courseId,
          sectionId: section.id,
        }),
        userId: input.userId,
        courseId: input.courseId,
        title: section.name,
        type: "section",
        text: section.summary,
      });
    }

    section.modules.forEach((module) => {
      const desc = module.description ?? "";
      if (desc) {
        baseKnowledgeSources.push({
          id: createAcademicSourceId({
            type: "module",
            courseId: input.courseId,
            moduleId: module.id,
          }),
          userId: input.userId,
          courseId: input.courseId,
          title: module.name,
          type: module.type === "assign" ? "assignment" : "module",
          text: desc,
        });
      }

      // Check cached PDF chunks
      module.contents.forEach((content) => {
        const isPdf =
          content.mimeType === "application/pdf" ||
          content.filename.toLowerCase().endsWith(".pdf");

        if (isPdf && content.downloadPath) {
          const sourceId = createAcademicSourceId({
            type: "file",
            courseId: input.courseId,
            moduleId: module.id,
            contentIndex: content.index,
          });
          const cacheKey = `${input.userId}:${sourceId}`;
          const cached = serverPdfCache.get(cacheKey);

          if (cached && cached.chunks.length > 0) {
            cached.lastAccessedAt = Date.now();
            cached.chunks.forEach((chunk) => {
              baseKnowledgeSources.push({
                id: chunk.id,
                userId: input.userId,
                courseId: input.courseId,
                title: content.filename,
                type: "file",
                text: chunk.text,
                url: content.downloadPath,
              });
            });
          }
        }
      });
    });
  });

  // Execute Phase 1 retrieval
  const phase1Retrieved = retrieveCourseContext({
    question: input.question,
    sources: baseKnowledgeSources,
    userId: input.userId,
    courseId: input.courseId,
    maxCharacters: input.maxCharacters,
  });

  const totalChars = phase1Retrieved.reduce((sum, s) => sum + s.text.length, 0);
  if (totalChars >= MIN_SUFFICIENT_CONTEXT_CHARS) {
    return phase1Retrieved;
  }

  // PHASE 2: Automatic PDF Discovery & Lazy Hydration
  const candidates: CandidatePdf[] = [];
  input.sections.forEach((section) => {
    section.modules.forEach((module) => {
      module.contents.forEach((content) => {
        const isPdf =
          content.mimeType === "application/pdf" ||
          content.filename.toLowerCase().endsWith(".pdf");

        if (isPdf && content.downloadPath) {
          const sourceId = createAcademicSourceId({
            type: "file",
            courseId: input.courseId,
            moduleId: module.id,
            contentIndex: content.index,
          });
          const cacheKey = `${input.userId}:${sourceId}`;
          const cached = serverPdfCache.get(cacheKey);

          // Only consider candidates not yet loaded or ready
          if (!cached || cached.source.textStatus === "not_loaded") {
            candidates.push({
              sourceId,
              moduleId: module.id,
              contentIndex: content.index,
              title: content.filename,
              filename: content.filename,
              sectionName: section.name,
              moduleName: module.name,
              moduleDescription: module.description,
              fileUrl: content.downloadPath,
              remoteFingerprint:
                content.modifiedAt ?? String(content.fileSize ?? 0),
              score: 0,
            });
          }
        }
      });
    });
  });

  const rankedCandidates = rankCandidatePdfSources({
    question: input.question,
    candidates,
  });

  // Fallback: If no candidate matched keyword terms (e.g., generic filenames like Unidad 1.pdf),
  // fallback to hydrating the top un-hydrated PDF candidates in section order.
  const candidatesToConsider =
    rankedCandidates.length > 0 ? rankedCandidates : candidates;

  const limit = input.maxOnDemandPdfs ?? AI_MAX_ON_DEMAND_PDFS_PER_QUERY;
  const toHydrate = candidatesToConsider.slice(0, limit);

  if (!toHydrate.length) {
    return phase1Retrieved;
  }

  // Lazy hydrate top candidates in parallel
  const hydratedResults = await Promise.allSettled(
    toHydrate.map((candidate) =>
      ensureAcademicSourceReady({
        userId: input.userId,
        courseId: input.courseId,
        sourceId: candidate.sourceId,
        moduleId: candidate.moduleId,
        contentIndex: candidate.contentIndex,
        title: candidate.title,
        filename: candidate.filename,
        fileUrl: candidate.fileUrl,
        moodleToken: input.moodleToken,
        remoteFingerprint: candidate.remoteFingerprint,
      }),
    ),
  );

  // Append newly hydrated chunks to knowledge sources
  hydratedResults.forEach((res) => {
    if (res.status === "fulfilled" && res.value.chunks.length > 0) {
      res.value.chunks.forEach((chunk) => {
        baseKnowledgeSources.push({
          id: chunk.sourceId,
          userId: input.userId,
          courseId: input.courseId,
          title: chunk.filename ?? chunk.title,
          type: "file",
          text: chunk.text,
          url: res.value.source.url,
        });
      });
    }
  });

  // Re-run Phase 2 retrieval with enriched knowledge base
  return retrieveCourseContext({
    question: input.question,
    sources: baseKnowledgeSources,
    userId: input.userId,
    courseId: input.courseId,
    maxCharacters: input.maxCharacters,
  });
}
