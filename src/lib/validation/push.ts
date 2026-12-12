import { z } from "zod";

/** A browser PushSubscription as `subscription.toJSON()` returns it. */
export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(1000)
    .refine((v) => v.startsWith("https://"), "Push address must use https"),
  keys: z.object({
    p256dh: z.string().min(20).max(200),
    auth: z.string().min(10).max(100),
  }),
});

export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

export const pushEndpointSchema = z.string().url().max(1000);
