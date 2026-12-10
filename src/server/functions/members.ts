import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { db } from "@/db";
import { flagExposed, getBlastRadius } from "@/server/domain/exposure";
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
import { linkUrl } from "@/server/link-url";
import { adminMiddleware, authMiddleware } from "@/server/middleware";
import { changeRoleSchema, createInviteSchema } from "@/server/schemas";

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
  .validator(createInviteSchema)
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
  .validator(changeRoleSchema)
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

const exposureSchema = z.object({
  projectId: z.string().min(1).optional(),
  userId: z.string().min(1),
});

/** Admins for the whole workspace, managers for their project: the domain checks which. */
export const blastRadiusFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(exposureSchema)
  .handler(({ context, data }) =>
    getBlastRadius(db, context.actor, data.userId, data.projectId)
  );

export const flagExposedFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(exposureSchema)
  .handler(({ context, data }) =>
    flagExposed(db, context.actor, data.userId, data.projectId)
  );
