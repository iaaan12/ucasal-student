import { notFound } from "next/navigation";

import { AiDiagnosticView } from "@/components/dev/ai-diagnostic-view";
import { getAiConfig } from "@/lib/config/server";
import { requireLocalSession } from "@/lib/auth/private-data";

export const dynamic = "force-dynamic";

export default async function AiDiagnosticPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  await requireLocalSession();
  const config = getAiConfig();
  return (
    <AiDiagnosticView
      initialStatus={{
        enabled: config.enabled,
        providerConfigured: Boolean(
          config.baseUrl && config.apiKey && config.model,
        ),
        model: config.model ?? null,
        apiKeyConfigured: Boolean(config.apiKey),
      }}
    />
  );
}
