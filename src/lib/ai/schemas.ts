import { z } from "zod";

const summarySourceSchema = z.object({
  id: z.string().min(1).max(160),
  title: z.string().trim().min(1).max(200),
  section: z.string().trim().max(200).optional(),
  text: z.string().trim().min(1).max(40_000),
});

export const summaryInputSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    sources: z.array(summarySourceSchema).min(1).max(20),
  })
  .superRefine((input, context) => {
    const total = input.sources.reduce(
      (sum, source) => sum + source.text.length,
      0,
    );
    if (total > 120_000) {
      context.addIssue({
        code: "custom",
        message: "Summary input is too large",
      });
    }
  });

export const studySummarySchema = z.object({
  title: z.string().trim().min(1).max(200),
  overview: z.string().trim().min(1).max(4_000),
  keyConcepts: z
    .array(
      z.object({
        concept: z.string().trim().min(1).max(200),
        explanation: z.string().trim().min(1).max(1_000),
      }),
    )
    .max(20),
  importantPoints: z.array(z.string().trim().min(1).max(600)).max(30),
  importantRelations: z
    .array(z.string().trim().min(1).max(800))
    .max(20)
    .optional(),
  possibleQuestions: z
    .array(z.string().trim().min(1).max(400))
    .max(20)
    .optional(),
  sourceCount: z.number().int().nonnegative().max(20),
});

export const courseKnowledgeSourceSchema = z.object({
  id: z.string().trim().min(1).max(240),
  title: z.string().trim().min(1).max(240),
  type: z.enum(["section", "module", "file", "assignment", "summary"]),
  text: z.string().trim().min(1).max(40_000),
  url: z.string().trim().max(2_000).optional(),
  page: z.number().int().positive().max(100_000).optional(),
});

export const courseQuestionInputSchema = z.object({
  courseId: z.number().int().positive(),
  question: z.string().trim().min(3).max(1_500),
  sources: z.array(courseKnowledgeSourceSchema).max(30).default([]),
});

export const courseAnswerSchema = z.object({
  answer: z.string().trim().min(1).max(8_000),
  citedSourceIds: z.array(z.string().trim().min(1).max(240)).max(12),
});

export const flashcardSetSchema = z.object({
  cards: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(160),
        front: z.string().trim().min(1).max(600),
        back: z.string().trim().min(1).max(1_500),
        sourceIds: z.array(z.string().trim().min(1).max(240)).min(1).max(8),
      }),
    )
    .min(1)
    .max(40),
});

const practiceQuestionSchema = z
  .object({
    id: z.string().trim().min(1).max(160),
    type: z.enum(["multiple_choice", "true_false", "short_answer"]),
    question: z.string().trim().min(1).max(1_000),
    options: z.array(z.string().trim().min(1).max(500)).max(8).optional(),
    correctAnswer: z.string().trim().min(1).max(1_000),
    explanation: z.string().trim().min(1).max(2_000),
    sourceIds: z.array(z.string().trim().min(1).max(240)).min(1).max(8),
  })
  .superRefine((question, context) => {
    if (
      question.type === "multiple_choice" &&
      (!question.options ||
        question.options.length < 2 ||
        !question.options.includes(question.correctAnswer))
    ) {
      context.addIssue({
        code: "custom",
        path: ["options"],
        message: "Multiple choice requires options containing the answer",
      });
    }
  });

export const practiceQuizSchema = z.object({
  questions: z.array(practiceQuestionSchema).min(1).max(20),
});

export const studyGenerationInputSchema = z.object({
  action: z.enum(["flashcards", "practice"]),
  courseId: z.number().int().positive(),
  title: z.string().trim().min(1).max(240),
  count: z.number().int().min(1).max(20),
  sources: z.array(courseKnowledgeSourceSchema).min(1).max(30),
});

export const weeklyPlanInputSchema = z.object({
  dailyMinutes: z.union([z.literal(30), z.literal(60), z.literal(120)]),
  hiddenCourseIds: z.array(z.number().int().positive()).max(100).default([]),
});

export const weeklyStudyPlanSchema = z.object({
  priorities: z
    .array(
      z.object({
        level: z.enum(["high", "medium", "low"]),
        pendingIds: z.array(z.string().trim().min(1).max(160)).min(1).max(10),
        title: z.string().trim().min(1).max(300),
        reason: z.string().trim().min(1).max(1_000),
        reviewItems: z.array(z.string().trim().min(1).max(300)).max(12),
      }),
    )
    .max(30),
  sessions: z
    .array(
      z.object({
        day: z.string().trim().min(1).max(80),
        durationMinutes: z.number().int().positive().max(120),
        focus: z.string().trim().min(1).max(300),
        pendingIds: z.array(z.string().trim().min(1).max(160)).min(1).max(10),
      }),
    )
    .max(14),
});

export type SummaryInputSchema = z.infer<typeof summaryInputSchema>;
