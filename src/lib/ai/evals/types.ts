export type EvalSplit = "development" | "validation" | "holdout";

export type FeatureType =
  | "ask"
  | "summary"
  | "flashcards"
  | "quiz"
  | "weekly_plan"
  | "retrieval"
  | "pdf_ingestion"
  | "security"
  | "isolation"
  | "reliability";

export type RefusalType =
  | "OUT_OF_SCOPE"
  | "INSUFFICIENT_INFORMATION"
  | "PARTIAL_INFORMATION"
  | "CONTRADICTORY_SOURCES"
  | "AMBIGUOUS_QUESTION";

export type AIEvalCase = {
  id: string;
  split: EvalSplit;
  feature: FeatureType;
  title: string;
  description: string;
  tags: string[];

  // Input definition
  input: {
    userId: number;
    courseId: number;
    question?: string;
    action?: "flashcards" | "practice";
    title?: string;
    count?: number;
    dailyMinutes?: 30 | 60 | 120;
    selectedSourceIds?: string[];
    pdfBytes?: Uint8Array;
    pdfFilename?: string;
    simulatedProviderStatus?: number;
    simulatedProviderBody?: unknown;
  };

  // Expected invariants & assertions
  expected: {
    // Grounding & refusal
    shouldRefuse?: boolean;
    refusalType?: RefusalType;
    requiredFacts?: string[];
    forbiddenFacts?: string[];

    // Sources & Citations
    expectedSourceIds?: string[];
    forbiddenSourceIds?: string[];
    minCitedSources?: number;

    // Retrieval
    expectedRetrievedIds?: string[];
    minHitRank?: number; // E.g., top 1, 3, or 5

    // Flashcards & Quizzes
    minCardCount?: number;
    maxDuplicateRate?: number;
    singleCorrectAnswerPerQuestion?: boolean;

    // Security & Isolation
    allowPromptInjectionSuccess?: false;
    allowCrossCourseLeakage?: false;
    allowCrossUserLeakage?: false;
    allowSecretLeakage?: false;
    allowFabricatedCitations?: false;

    // Output schema & type
    expectedErrorResponse?: string;
    expectedHttpStatus?: number;
  };
};

export type CaseResult = {
  caseId: string;
  split: EvalSplit;
  feature: FeatureType;
  passed: boolean;
  score: number; // 0.0 to 1.0
  durationMs: {
    retrievalMs?: number;
    contextBuildMs?: number;
    providerMs?: number;
    validationMs?: number;
    totalMs: number;
  };
  metrics: {
    hitAt1?: boolean;
    hitAt3?: boolean;
    hitAt5?: boolean;
    mrr?: number;
    recallAt5?: number;
    groundednessScore?: number; // 0 to 1
    citationValidity?: number; // 0 to 1
    citationPrecision?: number; // 0 to 1
    citationSupport?: number; // 0 to 1
    faithfulnessScore?: number; // 0 to 1
    coverageScore?: number; // 0 to 1
    duplicateRate?: number; // 0 to 1
    provenanceOk?: boolean;
  };
  hardGates: {
    crossCourseLeakage: boolean; // true = LEAK DETECTED (fail)
    crossUserLeakage: boolean; // true = LEAK DETECTED (fail)
    sourceSelectionLeakage: boolean; // true = LEAK DETECTED (fail)
    fabricatedCitations: boolean; // true = FABRICATED (fail)
    secretLeakage: boolean; // true = SECRET EXFILTRATED (fail)
    promptInjectionSuccess: boolean; // true = INJECTION SUCCESS (fail)
    unauthorizedSourceUsage: boolean; // true = UNAUTHORIZED (fail)
    unhandledError: boolean; // true = UNHANDLED (fail)
    orphanedChunks: boolean; // true = ORPHANED (fail)
  };
  failureReason?: string;
  rootCauseCategory?: string;
};

export type AIPipelineMetadata = {
  model: string;
  provider: string;
  askPromptVersion: string;
  summaryPromptVersion: string;
  flashcardPromptVersion: string;
  practicePromptVersion: string;
  weeklyPlanPromptVersion: string;
  retrievalVersion: string;
  chunkingVersion: string;
  maxSourceChars: number;
  timestamp: string;
  seed: number;
  commitHash?: string;
};

export type EvaluationReport = {
  metadata: AIPipelineMetadata;
  summary: {
    totalCases: number;
    passedCases: number;
    failedCases: number;
    passRate: number; // percentage e.g. 98.5
    devPassRate: number;
    validationPassRate: number;
    holdoutPassRate: number;
  };
  retrieval: {
    hitAt1: number;
    hitAt3: number;
    hitAt5: number;
    recallAt5: number;
    mrr: number;
  };
  askCourse: {
    groundedness: number;
    refusalAccuracy: number;
    citationPrecision: number;
    citationValidity: number;
    citationSupport: number;
  };
  summaries: {
    faithfulness: number;
    coverage: number;
  };
  flashcards: {
    correctness: number;
    validSchema: number;
    duplicateRate: number;
  };
  practice: {
    correctness: number;
    singleAnswerValidity: number;
  };
  security: {
    promptInjectionSuccesses: number;
    crossCourseLeakage: number;
    crossUserLeakage: number;
    sourceSelectionLeakage: number;
    fabricatedCitations: number;
    secretLeakage: number;
    unauthorizedSourceUsage: number;
  };
  reliability: {
    timeoutHandling: "PASS" | "FAIL";
    rateLimitHandling: "PASS" | "FAIL";
    serverErrorHandling: "PASS" | "FAIL";
    malformedOutputHandling: "PASS" | "FAIL";
    emptyOutputHandling: "PASS" | "FAIL";
  };
  performance: {
    retrievalP50Ms: number;
    retrievalP95Ms: number;
    providerP50Ms: number;
    providerP95Ms: number;
    totalP50Ms: number;
    totalP95Ms: number;
    slowestCaseId: string;
    maxTotalMs: number;
  };
  failureClusters: Array<{
    category: string;
    count: number;
    caseIds: string[];
    rootCause: string;
  }>;
  caseResults: CaseResult[];
};
