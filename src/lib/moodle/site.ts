import type { MoodleClient } from "@/lib/moodle/client";
import { normalizeSiteInfo } from "@/lib/moodle/normalizers";
import {
  moodleSiteInfoSchema,
  type MoodleSiteInfo,
} from "@/lib/moodle/schemas";
import { getMoodleClient } from "@/lib/moodle/server-client";
import type { UserProfile } from "@/lib/moodle/types";

export async function getRawSiteInfo(
  token: string,
  client: MoodleClient = getMoodleClient(),
): Promise<MoodleSiteInfo> {
  return client.call(
    token,
    "core_webservice_get_site_info",
    {},
    moodleSiteInfoSchema,
  );
}

export async function getSiteInfo(
  token: string,
  client: MoodleClient = getMoodleClient(),
): Promise<UserProfile> {
  return normalizeSiteInfo(await getRawSiteInfo(token, client));
}
