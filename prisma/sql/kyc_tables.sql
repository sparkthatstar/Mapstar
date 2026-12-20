-- Mapstar KYC (Didit) session tracking + webhook idempotency tables.
-- Idempotent: safe to run on every deploy via scripts/apply-kyc-schema.mjs.

CREATE TABLE IF NOT EXISTS "KycSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'didit',
    "providerSessionId" TEXT NOT NULL,
    "workflowId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'Not Started',
    "environment" TEXT,
    "url" TEXT,
    "lastEventAt" TIMESTAMP(3),
    "decision" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KycSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "KycSession_providerSessionId_key" ON "KycSession"("providerSessionId");
CREATE INDEX IF NOT EXISTS "KycSession_userId_createdAt_idx" ON "KycSession"("userId", "createdAt");

CREATE TABLE IF NOT EXISTS "WebhookEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WebhookEvent_provider_eventId_key" ON "WebhookEvent"("provider", "eventId");

-- Lock these tables down from the public Supabase REST API. Only the server
-- (Prisma, connecting as the table owner) reads/writes them.
ALTER TABLE "KycSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WebhookEvent" ENABLE ROW LEVEL SECURITY;
