import type { LoginInput } from "@/lib/validation/login";
import type { MoodleClient } from "@/lib/moodle/client";
import { getMoodleClient } from "@/lib/moodle/server-client";
import { getSiteInfo } from "@/lib/moodle/site";
import type { UserProfile } from "@/lib/moodle/types";

export type MoodleLoginResult = {
  token: string;
  user: UserProfile;
};

export async function loginToMoodle(
  credentials: LoginInput,
  client: MoodleClient = getMoodleClient(),
): Promise<MoodleLoginResult> {
  const token = await client.login(credentials.username, credentials.password);
  const user = await getSiteInfo(token, client);
  return { token, user };
}
