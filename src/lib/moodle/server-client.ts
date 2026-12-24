import { getMoodleBaseUrl, getMoodleTimeoutMs } from "@/lib/config/server";
import { createMoodleClient } from "@/lib/moodle/client";

export function getMoodleClient() {
  return createMoodleClient({
    baseUrl: getMoodleBaseUrl(),
    timeoutMs: getMoodleTimeoutMs(),
  });
}
