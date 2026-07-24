import { z } from "zod";

export const documentKindSchema = z.enum(["resume", "cover_letter", "transcript", "other"]);

export const updateDocumentKindSchema = z.object({
  kind: documentKindSchema,
});

export type UpdateDocumentKindBody = z.infer<typeof updateDocumentKindSchema>;
