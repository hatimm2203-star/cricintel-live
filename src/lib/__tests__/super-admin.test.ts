import { afterEach, describe, expect, it } from "vitest";
import { PERMISSION_DESCRIPTIONS, type PermissionKey } from "../rbac/permissions";
import { isAssignmentAuthorized } from "../rbac/guard";
import { isGlobalSuperAdmin, isSuperAdminEmail } from "../rbac/server";

const originalSuperAdminEmails = process.env.SUPER_ADMIN_EMAILS;

afterEach(() => {
  if (originalSuperAdminEmails === undefined) {
    delete process.env.SUPER_ADMIN_EMAILS;
  } else {
    process.env.SUPER_ADMIN_EMAILS = originalSuperAdminEmails;
  }
});

describe("Root super_admin authority (hatimm2203@gmail.com)", () => {
  it("recognizes hatimm2203@gmail.com case-insensitively regardless of env vars", () => {
    delete process.env.SUPER_ADMIN_EMAILS;
    expect(isSuperAdminEmail("hatimm2203@gmail.com")).toBe(true);
    expect(isSuperAdminEmail("  HatimM2203@GMAIL.com ")).toBe(true);
    expect(isSuperAdminEmail("other@gmail.com")).toBe(false);
    expect(isSuperAdminEmail(null)).toBe(false);

    process.env.SUPER_ADMIN_EMAILS = "backup-owner@example.com";
    expect(isSuperAdminEmail("hatimm2203@gmail.com")).toBe(true);
    expect(isSuperAdminEmail("backup-owner@example.com")).toBe(true);
  });

  it("identifies active global super_admin assignments only", () => {
    expect(
      isGlobalSuperAdmin([
        {
          role: "super_admin",
          scopeType: "global",
          scopeId: null,
          expiresAt: null,
        },
      ]),
    ).toBe(true);

    expect(
      isGlobalSuperAdmin([
        {
          role: "tournament_admin",
          scopeType: "global",
          scopeId: null,
          expiresAt: null,
        },
      ]),
    ).toBe(false);
  });

  it("grants global super_admin every application permission across all scopes", () => {
    const assignments = [
      {
        role: "super_admin" as const,
        scopeType: "global" as const,
        scopeId: null,
        expiresAt: null,
      },
    ];

    const allPermissions = Object.keys(PERMISSION_DESCRIPTIONS) as PermissionKey[];
    const scopes = [
      { scopeType: "global" as const },
      { scopeType: "tournament" as const, scopeId: "11111111-1111-4111-8111-111111111111" },
      { scopeType: "team" as const, scopeId: "22222222-2222-4222-8222-222222222222" },
      { scopeType: "match" as const, scopeId: "33333333-3333-4333-8333-333333333333" },
    ];

    for (const permission of allPermissions) {
      for (const scope of scopes) {
        expect(isAssignmentAuthorized(assignments, permission, scope)).toBe(true);
      }
    }
  });
});
