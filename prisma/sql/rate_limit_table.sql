-- Mapstar distributed rate-limit fallback buckets.
-- Used only when Upstash Redis is not configured/unreachable so serverless
-- instances still share a single rate-limit counter. Idempotent and safe to
-- run on every deploy via scripts/apply-rate-limit-schema.mjs.

CREATE TABLE IF NOT EXISTS "RateLimitBucket" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "resetAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

CREATE INDEX IF NOT EXISTS "RateLimitBucket_resetAt_idx" ON "RateLimitBucket"("resetAt");
