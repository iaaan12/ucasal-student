export type SummarySource = {
  id: string;
  title: string;
  section?: string;
  text: string;
};

export type SummaryInput = {
  title: string;
  sources: SummarySource[];
};

export type StudySummary = {
  title: string;
  overview: string;
  keyConcepts: Array<{ concept: string; explanation: string }>;
  importantPoints: string[];
  importantRelations?: string[];
  possibleQuestions?: string[];
  sourceCount: number;
};

export interface AIProvider {
  summarize(input: SummaryInput): Promise<StudySummary>;
}
