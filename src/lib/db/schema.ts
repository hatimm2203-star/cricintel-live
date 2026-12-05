import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

/**
 * Placeholder Phase 1 schema module.
 * Full Better Auth, RBAC, Tournament, Match, Transactional Delivery, and Audit tables
 * will be defined and pushed in Phase 2.
 */
export const systemHeartbeats = pgTable("system_heartbeats", {
  id: text("id").primaryKey(),
  note: text("note").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
