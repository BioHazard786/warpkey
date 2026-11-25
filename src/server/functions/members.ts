import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
import { z } from "zod";

import { db } from "@/db";
import {
  createInvite,
  createResetLink,
  listPendingLinks,
  revokeLink,
} from "@/server/domain/invites";
import {
  changeRole,
  listMembers,
  offboardMember,
} from "@/server/domain/members";
import { adminMiddleware, authMiddleware } from "@/server/middleware";

const linkUrl = (path: string, token: string) =>
  `${env.BETTER_AUTH_URL.replace(/\/$/u, "")}/${path}/${token}`;

export const listMembersFn = createServerFn({ method: "GET" })
  .middleware([adminMiddleware])
  .handler(async ({ context }) => {
    const [links, members] = await Promise.all([
      listPendingLinks(db, context.actor),
      listMembers(db, context.actor),
    ]);
    return { links, members };
  });

export const createInviteFn = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(z.object({ email: z.email(), role: z.enum(["admin", "member"]) }))
  .handler(async ({ context, data }) => {
    const { expiresAt, token } = await createInvite(db, context.actor, data);
    return { expiresAt, url: linkUrl("invite", token) };
  });

export const createResetLinkFn = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(z.object({ userId: z.string().min(1) }))
  .handler(async ({ context, data }) => {
    const { expiresAt, token } = await createResetLink(
      db,
      context.actor,
      data.userId
    );
    return { expiresAt, url: linkUrl("reset", token) };
  });

export const revokeLinkFn = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(z.object({ linkId: z.string().min(1) }))
  .handler(async ({ context, data }) => {
    await revokeLink(db, context.actor, data.linkId);
    return { ok: true };
  });

export const changeRoleFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    z.object({ role: z.enum(["admin", "member"]), userId: z.string().min(1) })
  )
  .handler(async ({ context, data }) => {
    await changeRole(db, context.actor, data.userId, data.role);
    return { ok: true };
  });

export const offboardFn = createServerFn({ method: "POST" })
  .middleware([adminMiddleware])
  .validator(z.object({ userId: z.string().min(1) }))
  .handler(async ({ context, data }) => {
    await offboardMember(db, context.actor, data.userId);
    return { ok: true };
  });
