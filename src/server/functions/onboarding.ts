import { createServerFn } from "@tanstack/react-start";
import { setCookie } from "@tanstack/react-start/server";
import { env } from "cloudflare:workers";
import { z } from "zod";

import { db } from "@/db";
import { auth } from "@/lib/auth";
import {
  INVITE_COOKIE,
  INVITE_HEADER,
  SETUP_COOKIE,
  SETUP_HEADER,
} from "@/lib/signup-request";
import { InvalidLinkError } from "@/server/domain/errors";
import {
  acceptReset,
  getInviteInfo,
  getResetInfo,
  MIN_PASSWORD_LENGTH,
} from "@/server/domain/invites";

const password = z.string().min(MIN_PASSWORD_LENGTH).max(128);

export const signUpOwner = createServerFn({ method: "POST" })
  .validator(
    z.object({
      email: z.email(),
      name: z.string().trim().min(1).max(80),
      password,
      setupToken: z.string().optional(),
    })
  )
  .handler(async ({ data }) => {
    await auth.api.signUpEmail({
      body: { email: data.email, name: data.name, password: data.password },
      headers: new Headers({ [SETUP_HEADER]: data.setupToken ?? "" }),
    });
    return { ok: true };
  });

/** Owner sign-up through OAuth can't send a header, so the setup token rides in a short-lived cookie. */
export const stashSetupForOAuth = createServerFn({ method: "POST" })
  .validator(z.object({ setupToken: z.string().max(200).optional() }))
  .handler(({ data }) => {
    if (data.setupToken) {
      setCookie(SETUP_COOKIE, data.setupToken, {
        httpOnly: true,
        maxAge: 600,
        path: "/api/auth",
        sameSite: "lax",
        secure: env.BETTER_AUTH_URL.startsWith("https://"),
      });
    }
    return { ok: true };
  });

export const getInvite = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(20).max(200) }))
  .handler(({ data }) => getInviteInfo(db, data.token));

export const acceptInvite = createServerFn({ method: "POST" })
  .validator(
    z.object({
      name: z.string().trim().min(1).max(80),
      password,
      token: z.string().min(20).max(200),
    })
  )
  .handler(async ({ data }) => {
    const invite = await getInviteInfo(db, data.token);
    if (!invite) {
      throw new InvalidLinkError();
    }
    await auth.api.signUpEmail({
      body: { email: invite.email, name: data.name, password: data.password },
      headers: new Headers({ [INVITE_HEADER]: data.token }),
    });
    return { ok: true };
  });

/**
 * OAuth sign-up has no way to carry the invite token, so stash it in a
 * short-lived httpOnly cookie that the callback request will send back.
 */
export const stashInviteForOAuth = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(20).max(200) }))
  .handler(async ({ data }) => {
    const invite = await getInviteInfo(db, data.token);
    if (!invite) {
      throw new InvalidLinkError();
    }
    setCookie(INVITE_COOKIE, data.token, {
      httpOnly: true,
      maxAge: 600,
      path: "/api/auth",
      sameSite: "lax",
      secure: env.BETTER_AUTH_URL.startsWith("https://"),
    });
    return { email: invite.email };
  });

export const getReset = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(20).max(200) }))
  .handler(({ data }) => getResetInfo(db, data.token));

export const completeReset = createServerFn({ method: "POST" })
  .validator(z.object({ password, token: z.string().min(20).max(200) }))
  .handler(async ({ data }) => {
    const ctx = await auth.$context;
    await acceptReset(db, data.token, data.password, {
      setPassword: async (userId, plain) => {
        await ctx.internalAdapter.updatePassword(
          userId,
          await ctx.password.hash(plain)
        );
      },
    });
    return { ok: true };
  });
