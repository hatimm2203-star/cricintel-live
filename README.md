# CricIntel Live

Independent Cricket Tournament Management, Offline-Resilient Ball-by-Ball Scoring & Real-Time Match Center.

## Stack (100% Free-Tier First)
- **Framework:** Next.js (App Router) + TypeScript
- **Database:** Neon Serverless PostgreSQL (`@neondatabase/serverless` `Pool` + Drizzle ORM)
- **Auth & RBAC:** Better Auth + 10-role scoped RBAC (`super_admin` to `viewer`)
- **Media Storage:** Vercel Blob (`@vercel/blob`)
- **Realtime:** Ably Pub/Sub (Free Plan) + Cached HTTP Polling Fallback
- **Offline Outbox:** Browser IndexedDB queue with `idempotency_key` deduplication

## Local Setup
1. Copy `.env.example` to `.env.local` and fill required credentials.
2. Run `npm install`.
3. Push Drizzle schema to Neon: `npm run db:push`.
4. Start dev server: `npm run dev`.
