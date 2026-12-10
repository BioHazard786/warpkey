/** Input schemas shared by the web's server functions and the /api/v1 routes. */
import { z } from "zod";

import {
  MAX_BUNDLE_CIPHERTEXT,
  MAX_SHARE_CIPHERTEXT,
} from "@/lib/share-crypto";

import {
  MAX_SHARE_TTL_MS,
  MAX_SHARE_VIEWS,
  MIN_SHARE_TTL_MS,
} from "./domain/shares";

export const id = z.string().min(1).max(100);

export const createProjectSchema = z.object({
  clientName: z.string().max(120).optional(),
  description: z.string().max(1000).optional(),
  name: z.string().max(120),
});

/** Optional end of access; ISO strings from the JSON API are accepted too. */
const accessUntil = z.coerce.date().nullable().optional();

export const setProjectMemberSchema = z.object({
  expiresAt: accessUntil,
  projectId: id,
  role: z.enum(["manager", "editor", "viewer"]),
  userId: id,
});

export const grantCredentialSchema = z.object({
  credentialId: id,
  expiresAt: accessUntil,
  permission: z.enum(["viewer", "editor"]),
  userId: id,
});

const shareBlob = {
  iv: z.string().min(1).max(64),
  maxViews: z.number().int().min(1).max(MAX_SHARE_VIEWS),
  pinProof: z.string().min(1).max(100).optional(),
  pinSalt: z.string().min(1).max(100).optional(),
  ttlMs: z.number().int().min(MIN_SHARE_TTL_MS).max(MAX_SHARE_TTL_MS),
};

export const createShareSchema = z.object({
  ...shareBlob,
  ciphertext: z.string().min(1).max(MAX_SHARE_CIPHERTEXT),
  credentialId: id,
});

export const createProjectShareSchema = z.object({
  ...shareBlob,
  ciphertext: z.string().min(1).max(MAX_BUNDLE_CIPHERTEXT),
  projectId: id,
});

const assignableRole = z.enum(["admin", "member"]);

export const createInviteSchema = z.object({
  email: z.email(),
  role: assignableRole,
});

export const changeRoleSchema = z.object({ role: assignableRole, userId: id });

export const settingsSchema = z
  .object({
    membersCanCreateProjects: z.boolean().optional(),
    requireStrongAuth: z.boolean().optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, "Nothing to change.");
