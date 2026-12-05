import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { getDb } from "./db";
import {
  accounts,
  auditLogs,
  notificationPreferences,
  sessions,
  userRoleAssignments,
  users,
  verifications,
} from "./db/schema";
import { getAppBaseUrl } from "./env";
import { getPasswordResetDispatchHook } from "./auth-reset-hook";
import { isSuperAdminEmail } from "./rbac/server";

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

function buildTrustedOrigins(): string[] {
  const origins = new Set<string>([
    "http://localhost:3000",
    "https://cricintel-live.vercel.app",
    "https://cricintel-live-*.vercel.app",
  ]);
  if (process.env.BETTER_AUTH_URL?.trim()) {
    origins.add(process.env.BETTER_AUTH_URL.trim().replace(/\/+$/, ""));
  }
  if (process.env.VERCEL_URL?.trim()) {
    origins.add(`https://${process.env.VERCEL_URL.trim()}`);
  }
  if (process.env.VERCEL_BRANCH_URL?.trim()) {
    origins.add(`https://${process.env.VERCEL_BRANCH_URL.trim()}`);
  }
  return Array.from(origins);
}

function createAuthInstance() {
  const db = getDb();

  return betterAuth({
    appName: "CricIntel Live",
    baseURL: getAppBaseUrl(),
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: buildTrustedOrigins(),
    database: drizzleAdapter(db, {
      provider: "pg",
      usePlural: true,
      schema: {
        users,
        sessions,
        accounts,
        verifications,
      },
    }),
    user: {
      additionalFields: {
        phone: {
          type: "string",
          required: false,
        },
        isActive: {
          type: "boolean",
          required: false,
          defaultValue: true,
          input: false,
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
      resetPasswordTokenExpiresIn: 3600,
      async sendResetPassword({ user, url, token }) {
        await db.insert(auditLogs).values({
          actorUserId: user.id,
          action: "auth.password_reset_requested",
          resourceType: "user",
          resourceId: user.id,
          metadataJson: { emailMasked: maskEmail(user.email) },
        });

        const hook = getPasswordResetDispatchHook();
        if (hook) {
          await hook({ userId: user.id, email: user.email, url, token });
          return;
        }

        if (process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim()) {
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: process.env.EMAIL_FROM.trim(),
              to: user.email,
              subject: "Reset your CricIntel Live password",
              text: `Use this link within 1 hour to reset your CricIntel Live password: ${url}`,
            }),
          });
          if (!response.ok) {
            throw new Error(`Password reset email dispatch failed (${response.status})`);
          }
          return;
        }

        console.info(`[auth] Password reset token issued for user ${user.id}`);
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      cookieCache: {
        enabled: true,
        maxAge: 5 * 60,
      },
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            if (isSuperAdminEmail(user.email)) {
              await db
                .insert(userRoleAssignments)
                .values({
                  userId: user.id,
                  role: "super_admin",
                  scopeType: "global",
                  scopeId: null,
                })
                .onConflictDoNothing();

              await db.insert(auditLogs).values({
                actorUserId: user.id,
                action: "rbac.super_admin_bootstrapped",
                resourceType: "user",
                resourceId: user.id,
                metadataJson: { emailMasked: maskEmail(user.email) },
              });
            }

            await db
              .insert(userRoleAssignments)
              .values({
                userId: user.id,
                role: "viewer",
                scopeType: "global",
                scopeId: null,
              })
              .onConflictDoNothing();

            await db
              .insert(notificationPreferences)
              .values({
                userId: user.id,
              })
              .onConflictDoNothing();
          },
        },
      },
      session: {
        create: {
          before: async (session) => {
            const [row] = await db
              .select({
                id: users.id,
                email: users.email,
                isActive: users.isActive,
              })
              .from(users)
              .where(eq(users.id, session.userId))
              .limit(1);

            if (row && isSuperAdminEmail(row.email)) {
              if (!row.isActive) {
                await db
                  .update(users)
                  .set({ isActive: true })
                  .where(eq(users.id, row.id));
              }
              await db
                .insert(userRoleAssignments)
                .values({
                  userId: row.id,
                  role: "super_admin",
                  scopeType: "global",
                  scopeId: null,
                })
                .onConflictDoNothing();
              return;
            }

            if (row && !row.isActive) {
              throw new APIError("FORBIDDEN", {
                message: "Account is deactivated",
              });
            }
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type BetterAuthInstance = ReturnType<typeof createAuthInstance>;

let _auth: BetterAuthInstance | null = null;

export function getAuth(): BetterAuthInstance {
  if (!_auth) {
    _auth = createAuthInstance();
  }
  return _auth;
}

export function resetAuthInstanceForTests(): void {
  _auth = null;
}
