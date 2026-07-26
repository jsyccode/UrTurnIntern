import { z } from "zod";

export const applicationStatusSchema = z.enum([
  "wishlist",
  "applied",
  "oa",
  "interview",
  "offer",
  "rejected",
  "ghosted",
]);

export const createApplicationSchema = z.object({
  company: z.string().min(1, "Company is required").max(200),
  role: z.string().min(1, "Role is required").max(200),
  platform: z.string().max(100).nullish(),
  url: z
    .union([z.literal(""), z.string().url(), z.null()])
    .transform((v) => (v === "" ? null : v))
    .optional(),
  status: applicationStatusSchema.default("wishlist"),
  notes: z.string().max(5000).nullish(),
  deadline: z
    .union([
      z.literal(""),
      z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD"),
      z.string().datetime(),
      z.null(),
    ])
    .transform((v) => (v === "" || v === null || v === undefined ? null : v))
    .optional(),
  // The resume library entry to use as this application's submitted resume,
  // or null to unlink one. Ownership of the referenced resume is verified in
  // the service layer (this schema only checks shape).
  resumeId: z.string().uuid().nullable().optional(),
});

export const updateApplicationSchema = createApplicationSchema.partial();

export type CreateApplicationBody = z.infer<typeof createApplicationSchema>;
export type UpdateApplicationBody = z.infer<typeof updateApplicationSchema>;
