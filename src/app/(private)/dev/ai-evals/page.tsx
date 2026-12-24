import { notFound } from "next/navigation";
import { requireLocalSession } from "@/lib/auth/private-data";
import { AiEvalsDashboard } from "@/components/dev/ai-evals-dashboard";
import { runEvaluationSuite } from "@/lib/ai/evals/runner";

export const dynamic = "force-dynamic";

export default async function AiEvalsPage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

  await requireLocalSession();
  const initialReport = await runEvaluationSuite();

  return <AiEvalsDashboard initialReport={initialReport} />;
}
