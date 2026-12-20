import { passkey } from "@better-auth/passkey";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import {
  admin,
  bearer,
  deviceAuthorization,
  lastLoginMethod,
  twoFactor,
} from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access";

import * as authSchema from "@/db/auth-schema";
import type { Db } from "@/db/client";
import { recordEvent } from "@/server/domain/audit";
import {
  authorizeSignup,
  completeSignup,
  SignupDeniedError,
} from "@/server/domain/signup";

import { apkKeyHashOrigin } from "./android-app";
import { DEVICE_CLIENTS, EXTENSION_CLIENT_ID } from "./device-clients";
import { generateUserCode } from "./device-link";
import { googleUserInfo } from "./google-photo";
import { hashPassword, verifyPassword } from "./password-hash";
import { readSignupCredentials, SIGNUP_DENIED } from "./signup-request";
import { tagBrave, tagExtension } from "./user-agent";

const ac = createAccessControl(defaultStatements);
// Only `owner` gets Better Auth's raw admin API. Workspace admins act through
// our own audited domain functions so they cannot, for example, self-promote.
const roles = {
  admin: ac.newRole({ session: [], user: [] }),
  member: ac.newRole({ session: [], user: [] }),
  owner: ac.newRole({ ...adminAc.statements }),
};

export interface AuthConfig {
  /** Signing certificates of the Android app; passkeys accept ceremonies from them. */
  androidCerts?: string[];
  baseURL: string;
  db: Db;
  extraPlugins?: Parameters<typeof betterAuth>[0]["plugins"];
  github?: { clientId: string; clientSecret: string };
  google?: { clientId: string; clientSecret: string };
  secret: string;
  /** When set, the very first signup must present this value (x-setup-token). */
  setupSecret?: string;
}

const deny = (e: unknown): never => {
  if (e instanceof SignupDeniedError) {
    // The code makes OAuth callbacks redirect to /login?error=… instead of returning JSON.
    throw new APIError("FORBIDDEN", {
      code: SIGNUP_DENIED,
      message: e.message,
    });
  }
  throw e;
};

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export const createAuth = (config: AuthConfig) =>
  betterAuth({
    baseURL: config.baseURL,
    databaseHooks: {
      session: {
        create: {
          // A phone approved from the web gets its session here, with no password to show for it.
          after: async (created, ctx) => {
            if (ctx?.path !== "/device/token") {
              return;
            }
            await recordEvent(config.db, {
              action: "auth.device_sign_in",
              actorId: created.userId,
              ip: created.ipAddress,
              targetId: created.id,
              targetType: "session",
              userAgent: created.userAgent,
            });
          },
          // Brave's user agent is identical to Chrome's; only Sec-CH-UA names it.
          before: (incoming, ctx) => {
            const headers = ctx?.headers ?? ctx?.request?.headers;
            const userAgent =
              incoming.userAgent ?? headers?.get("user-agent") ?? null;
            const fromExtension =
              ctx?.path === "/device/token" &&
              ctx.body?.client_id === EXTENSION_CLIENT_ID;
            return Promise.resolve({
              data: {
                ...incoming,
                userAgent: tagBrave(
                  fromExtension ? tagExtension(userAgent) : userAgent,
                  headers?.get("sec-ch-ua") ?? null
                ),
              },
            });
          },
        },
      },
      user: {
        create: {
          after: async (created, ctx) => {
            try {
              await completeSignup(
                config.db,
                { email: created.email, userId: created.id },
                readSignupCredentials(ctx, created.email)
              );
            } catch (error) {
              deny(error);
            }
          },
          before: async (incoming, ctx) => {
            try {
              const decision = await authorizeSignup(
                config.db,
                readSignupCredentials(ctx, incoming.email),
                { setupSecret: config.setupSecret }
              );
              return {
                data: {
                  ...incoming,
                  emailVerified: true,
                  role: decision.kind === "owner" ? "owner" : decision.role,
                },
              };
            } catch (error) {
              return deny(error);
            }
          },
        },
      },
    },
    database: drizzleAdapter(config.db, {
      provider: "sqlite",
      schema: authSchema,
    }),
    emailAndPassword: {
      autoSignIn: true,
      enabled: true,
      minPasswordLength: 10,
      password: { hash: hashPassword, verify: verifyPassword },
    },
    onAPIError: { errorURL: `${config.baseURL}/login` },
    plugins: [
      admin({ ac, adminRoles: ["owner"], defaultRole: "member", roles }),
      // Native apps sign in without cookies: the token comes back in `set-auth-token`.
      bearer(),
      // "Approve from web": the app shows a code, a signed-in browser accepts it.
      deviceAuthorization({
        expiresIn: "10m",
        generateUserCode,
        validateClient: (clientId) => Object.hasOwn(DEVICE_CLIENTS, clientId),
        verificationUri: `${config.baseURL}/device`,
      }),
      // Remembers the last sign-in method in a readable cookie so /login can highlight it.
      lastLoginMethod({ maxAge: ONE_YEAR_SECONDS }),
      passkey({
        // A passkey replaces password and code, so it must check who is holding it.
        authenticatorSelection: { userVerification: "required" },
        origin: [
          new URL(config.baseURL).origin,
          ...(config.androidCerts ?? []).map(apkKeyHashOrigin),
        ],
        rpID: new URL(config.baseURL).hostname,
        rpName: "Warpkey",
      }),
      // Only password sign-in asks for the code; passkeys and OAuth skip it.
      twoFactor({ issuer: "Warpkey" }),
      ...(config.extraPlugins ?? []),
    ],
    rateLimit: { storage: "database" },
    secret: config.secret,
    session: { expiresIn: 60 * 60 * 24 * 7, freshAge: 60 * 5 },
    socialProviders: {
      // Refreshes name and profile photo from the provider on every sign-in.
      ...(config.github
        ? { github: { ...config.github, overrideUserInfoOnSignIn: true } }
        : {}),
      ...(config.google
        ? {
            google: {
              ...config.google,
              getUserInfo: googleUserInfo(config.google),
              overrideUserInfoOnSignIn: true,
            },
          }
        : {}),
    },
    trustedOrigins: [config.baseURL],
  });

export type Auth = ReturnType<typeof createAuth>;
