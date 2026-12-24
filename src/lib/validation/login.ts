import { z } from "zod";

export const loginInputSchema = z
  .object({
    username: z.string().trim().min(1).max(254),
    password: z.string().min(1).max(512),
  })
  .strict();

export type LoginInput = z.infer<typeof loginInputSchema>;
