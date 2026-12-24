import { noStoreJson } from "@/lib/http/responses";
import { readSessionCookie } from "@/lib/auth/cookies";
import { runEvaluationSuite } from "@/lib/ai/evals/runner";

export async function GET(): Promise<Response> {
  if (process.env.NODE_ENV !== "development") {
    return noStoreJson({ error: "NOT_FOUND" }, { status: 404 });
  }

  const session = await readSessionCookie();
  if (!session) {
    return noStoreJson({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const report = await runEvaluationSuite();
  return noStoreJson(report);
}

export async function POST(request: Request): Promise<Response> {
  if (process.env.NODE_ENV !== "development") {
    return noStoreJson({ error: "NOT_FOUND" }, { status: 404 });
  }

  const session = await readSessionCookie();
  if (!session) {
    return noStoreJson({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  let mode: string = "all";
  try {
    const body = (await request.json()) as { mode?: string };
    if (typeof body?.mode === "string") mode = body.mode;
  } catch {
    // Default mode
  }

  const report = await runEvaluationSuite({
    splitFilter:
      mode === "dev"
        ? "development"
        : mode === "val"
          ? "validation"
          : mode === "holdout"
            ? "holdout"
            : undefined,
  });

  return noStoreJson(report);
}
