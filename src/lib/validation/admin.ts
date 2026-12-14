import { z } from "zod";
import { bannerSchema } from "@/lib/settings/product-settings";

/** Shared by the feedback form (browser) and the server action. */
export const FEEDBACK_KINDS = [
  { value: "bug", label: "Something isn't working" },
  { value: "idea", label: "An idea" },
  { value: "question", label: "A question" },
  { value: "other", label: "Something else" },
] as const;

export const feedbackSchema = z.object({
  kind: z.enum(["bug", "idea", "question", "other"]),
  message: z.string().trim().min(5, "Write a few words so we know what you mean.").max(2000, "Keep it under 2,000 characters."),
  page: z
    .string()
    .trim()
    .max(200)
    .regex(/^\/[A-Za-z0-9/_.-]*$/)
    .optional()
    .nullable()
    .catch(null),
});
export type FeedbackInput = z.input<typeof feedbackSchema>;

export const FEEDBACK_STATUSES = ["new", "triaged", "resolved", "closed"] as const;

export const uuidSchema = z.uuid("That item doesn't exist.");

export const feedbackStatusSchema = z.object({
  id: uuidSchema,
  status: z.enum(FEEDBACK_STATUSES),
});

export const feedbackNoteSchema = z.object({
  id: uuidSchema,
  note: z.string().trim().min(1, "Write a note first.").max(2000, "Keep notes under 2,000 characters."),
});

export const userDisableSchema = z.object({
  userId: uuidSchema,
  disabled: z.boolean(),
});

const safeLink = z
  .string()
  .trim()
  .max(200)
  .refine((v) => v === "" || (/^\/[A-Za-z0-9/_?=&.-]*$/.test(v) && !v.startsWith("//")), "Use a FinSight path such as /overview.")
  .transform((v) => (v === "" ? null : v));

export const broadcastSchema = z.object({
  title: z.string().trim().min(1, "Give it a title.").max(140, "Keep the title under 140 characters."),
  body: z
    .string()
    .trim()
    .max(1000, "Keep the message under 1,000 characters.")
    .transform((v) => (v === "" ? null : v)),
  link: safeLink,
  audience: z.enum(["all", "onboarded"]),
  sendPush: z.boolean(),
});
export type BroadcastInput = z.input<typeof broadcastSchema>;

export const settingUpdateSchema = z.discriminatedUnion("key", [
  z.object({ key: z.literal("announcement_banner"), value: bannerSchema }),
  z.object({ key: z.literal("signups_open"), value: z.boolean() }),
  z.object({ key: z.literal("ai_paused"), value: z.boolean() }),
  z.object({ key: z.literal("push_paused"), value: z.boolean() }),
]);
export type SettingUpdate = z.infer<typeof settingUpdateSchema>;
