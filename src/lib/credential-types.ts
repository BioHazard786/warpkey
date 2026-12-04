import { z } from "zod";

export const CREDENTIAL_TYPES = [
  "login",
  "api_key",
  "database",
  "server",
  "ssh",
  "rdp",
  "ftp",
  "vpn",
  "wifi",
  "env",
  "note",
] as const;
export type CredentialType = (typeof CREDENTIAL_TYPES)[number];

export const MAX_ATTACHMENT_BYTES = 64 * 1024;
export const MAX_TOTAL_ATTACHMENT_BYTES = 256 * 1024;
export const MAX_ATTACHMENTS = 5;

/** Decoded byte length of a base64 string, without decoding it. */
export const base64Bytes = (data: string): number => {
  const padding = data.endsWith("==") ? 2 : Number(data.endsWith("="));
  return Math.floor((data.length * 3) / 4) - padding;
};

export const attachmentSchema = z.object({
  data: z
    .string()
    .regex(/^[A-Za-z0-9+/]*={0,2}$/u, "Attachment must be base64")
    .refine((d) => base64Bytes(d) <= MAX_ATTACHMENT_BYTES, {
      message: `Each attachment must be at most ${MAX_ATTACHMENT_BYTES / 1024}KB`,
    }),
  mime: z.string().max(100).default("application/octet-stream"),
  name: z.string().min(1).max(200),
});

export const secretPayloadSchema = z
  .object({
    apiKey: z.string().max(4000).optional(),
    attachments: z.array(attachmentSchema).max(MAX_ATTACHMENTS).optional(),
    env: z.string().max(20_000).optional(),
    fields: z
      .array(
        z.object({
          label: z.string().min(1).max(80),
          value: z.string().max(4000),
        })
      )
      .max(30)
      .optional(),
    notes: z.string().max(10_000).optional(),
    password: z.string().max(1000).optional(),
    privateKey: z.string().max(20_000).optional(),
    totpSecret: z.string().max(500).optional(),
  })
  .refine(
    (p) =>
      (p.attachments ?? []).reduce((n, a) => n + base64Bytes(a.data), 0) <=
      MAX_TOTAL_ATTACHMENT_BYTES,
    {
      message: `Attachments may total at most ${MAX_TOTAL_ATTACHMENT_BYTES / 1024}KB`,
      path: ["attachments"],
    }
  );
export type SecretPayload = z.infer<typeof secretPayloadSchema>;

export const credentialInputSchema = z.object({
  rotateBy: z.date().nullable().optional(),
  secret: secretPayloadSchema,
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
  title: z.string().trim().min(1, "Title is required").max(120),
  type: z.enum(CREDENTIAL_TYPES),
  url: z.string().trim().max(500).optional(),
  username: z.string().trim().max(200).optional(),
});
export type CredentialInput = z.input<typeof credentialInputSchema>;

// Kept small: each row is one D1 query, and a free-plan request may run 50.
export const IMPORT_BATCH = 25;
export const importBatchSchema = z
  .array(credentialInputSchema)
  .min(1)
  .max(IMPORT_BATCH);

export const credentialPatchSchema = credentialInputSchema
  .partial()
  .extend({ tags: credentialInputSchema.shape.tags.optional() });
export type CredentialPatch = z.input<typeof credentialPatchSchema>;
