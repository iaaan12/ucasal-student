import { normalizeSearchText } from "@/lib/search/academic-search";

export type CourseKnowledgeSource = {
  id: string;
  userId: number;
  courseId: number;
  title: string;
  type: "section" | "module" | "file" | "assignment" | "summary";
  text: string;
  url?: string;
  page?: number;
};

export type RetrievedCourseSource = CourseKnowledgeSource & {
  score: number;
};

const stopWords = new Set([
  "a",
  "al",
  "como",
  "cual",
  "de",
  "del",
  "el",
  "en",
  "es",
  "esta",
  "la",
  "las",
  "los",
  "que",
  "un",
  "una",
  "y",
]);

function stemWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith("es") && word.length > 4) return word.slice(0, -2);
  if (word.endsWith("s") && word.length > 3) return word.slice(0, -1);
  return word;
}

function queryWords(question: string): string[] {
  const normalized = normalizeSearchText(question).replace(
    /[^\p{Letter}\p{Number}\s]/gu,
    " ",
  );
  return normalized
    .split(/\s+/u)
    .filter((word) => word.length >= 3 && !stopWords.has(word));
}

function sourceScore(
  source: CourseKnowledgeSource,
  rawWords: string[],
  rawQuestion: string,
): number {
  const title = normalizeSearchText(source.title);
  const text = normalizeSearchText(source.text);
  const combined = `${title} ${text}`;
  const normalizedQuestion = normalizeSearchText(rawQuestion);

  const stemmedQueryWords = rawWords.map(stemWord);
  const stemmedCombinedWords = combined
    .replace(/[^\p{Letter}\p{Number}\s]/gu, " ")
    .split(/\s+/u)
    .map(stemWord);

  const combinedSet = new Set(stemmedCombinedWords);
  let matchedCount = 0;
  let score = 0;

  for (let i = 0; i < rawWords.length; i++) {
    const rawWord = rawWords[i];
    const stemmedWord = stemmedQueryWords[i];

    const inTitle = title.includes(rawWord) || title.includes(stemmedWord);
    const inText = combinedSet.has(rawWord) || combinedSet.has(stemmedWord);

    if (inTitle || inText) {
      matchedCount++;
      if (inTitle) score += 15;
      if (inText) score += 5;
    }
  }

  if (matchedCount === 0) return 0;

  // Exact phrase match bonus
  if (rawQuestion.length >= 5 && combined.includes(normalizedQuestion)) {
    score += 40;
  }

  // Bonus for matching multiple consecutive query words
  for (let i = 0; i < rawWords.length - 1; i++) {
    const pair = `${rawWords[i]} ${rawWords[i + 1]}`;
    if (combined.includes(pair)) {
      score += 15;
    }
  }

  return score;
}

export function retrieveCourseContext(input: {
  question: string;
  sources: readonly CourseKnowledgeSource[];
  userId: number;
  courseId: number;
  maxCharacters: number;
}): RetrievedCourseSource[] {
  const words = queryWords(input.question);
  if (!words.length || input.maxCharacters <= 0) return [];

  const ranked = input.sources
    .filter(
      (source) =>
        source.userId === input.userId &&
        source.courseId === input.courseId &&
        source.text.trim().length > 0,
    )
    .map((source) => ({
      ...source,
      score: sourceScore(source, words, input.question),
    }))
    .filter((source) => source.score > 0)
    .sort(
      (left, right) =>
        right.score - left.score || left.title.localeCompare(right.title),
    );

  let remaining = input.maxCharacters;
  const selected: RetrievedCourseSource[] = [];
  for (const source of ranked) {
    if (remaining <= 0) break;
    const text = source.text.trim().slice(0, remaining);
    if (!text) continue;
    selected.push({ ...source, text });
    remaining -= text.length;
  }
  return selected;
}

export function resolveCitedSources(
  citedSourceIds: readonly string[],
  retrieved: readonly RetrievedCourseSource[],
): RetrievedCourseSource[] {
  const cited = new Set(citedSourceIds);
  const resolved = retrieved.filter((source) => cited.has(source.id));
  return resolved.length ? resolved : [...retrieved];
}
