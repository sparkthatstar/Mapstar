-- Mapstar payments (Flutterwave tenancy escrow checkout) table.
-- Idempotent: safe to run on every deploy via scripts/apply-payments-schema.mjs.

CREATE TABLE IF NOT EXISTS "Payment" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'flutterwave',
    "amountNaira" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "breakdown" JSONB NOT NULL,
    "checkoutUrl" TEXT,
    "providerTransactionId" TEXT,
    "providerRef" TEXT,
    "paidAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "releasedBy" TEXT,
    "refundedAt" TIMESTAMP(3),
    "refundedBy" TEXT,
    "providerRefundId" TEXT,
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Payment_reference_key" ON "Payment"("reference");
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_providerTransactionId_key" ON "Payment"("providerTransactionId");
CREATE INDEX IF NOT EXISTS "Payment_dealId_idx" ON "Payment"("dealId");
CREATE INDEX IF NOT EXISTS "Payment_status_idx" ON "Payment"("status");
CREATE INDEX IF NOT EXISTS "Payment_createdAt_idx" ON "Payment"("createdAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Payment_dealId_fkey'
  ) THEN
    ALTER TABLE "Payment"
      ADD CONSTRAINT "Payment_dealId_fkey"
      FOREIGN KEY ("dealId") REFERENCES "Deal"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- Only the server (Prisma as table owner) may access Payment rows. The deploy
-- lockdown script also revokes privileges, but enable RLS here too so the
-- table is never exposed through PostgREST even before lockdown runs.
ALTER TABLE "Payment" ENABLE ROW LEVEL SECURITY;
