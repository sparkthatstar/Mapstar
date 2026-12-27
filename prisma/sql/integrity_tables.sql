-- Idempotent Mapstar Agent Integrity Score (MIS) schema additions
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phoneVerifiedAt" TIMESTAMP(3);
ALTER TABLE "Review" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Listing" ADD COLUMN IF NOT EXISTS "lastRenewedAt" TIMESTAMP(3);
-- Prisma INSERTs include every scalar column, so User columns added to the
-- schema without a migration fail user.create() (signup) with P2022 even
-- when the app never writes them directly.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "canSellCars" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "starCredits" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "DealAttribution" (
  "id" TEXT NOT NULL,
  "dealId" TEXT NOT NULL,
  "agentUserId" TEXT NOT NULL,
  "shareRatio" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DealAttribution_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "DealAttribution_dealId_agentUserId_key" ON "DealAttribution"("dealId", "agentUserId");
CREATE INDEX IF NOT EXISTS "DealAttribution_agentUserId_idx" ON "DealAttribution"("agentUserId");

CREATE TABLE IF NOT EXISTS "IntegrityPenalty" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "severity" TEXT NOT NULL,
  "deduction" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "confirmedBy" TEXT NOT NULL,
  "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  "revokedBy" TEXT,
  "appealStatus" TEXT NOT NULL DEFAULT 'NONE',
  "appealNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IntegrityPenalty_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "IntegrityPenalty_userId_confirmedAt_idx" ON "IntegrityPenalty"("userId", "confirmedAt");

CREATE TABLE IF NOT EXISTS "IntegrityScoreSnapshot" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "modelVersion" TEXT NOT NULL DEFAULT 'v2.1',
  "mis" INTEGER NOT NULL,
  "confidence" DOUBLE PRECISION NOT NULL,
  "confidenceBand" TEXT NOT NULL,
  "components" JSONB NOT NULL,
  "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IntegrityScoreSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "IntegrityScoreSnapshot_userId_computedAt_idx" ON "IntegrityScoreSnapshot"("userId", "computedAt");

ALTER TABLE "DealAttribution" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IntegrityPenalty" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IntegrityScoreSnapshot" ENABLE ROW LEVEL SECURITY;
