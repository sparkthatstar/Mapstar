-- Mapstar double-entry financial ledger, seller payouts, reconciliation
-- alerts, and seller bank-detail columns. Idempotent; safe to run on every
-- deploy via scripts/apply-finance-schema.mjs (or manually in Supabase SQL
-- editor). Posted ledger rows are append-only: corrections use reversing
-- or adjustment journals, never edits/deletes.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bankCode" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bankName" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bankAccountNumber" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bankAccountName" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bankVerifiedAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "FinancialLedgerEntry" (
  "id" TEXT NOT NULL,
  "journalRef" TEXT NOT NULL,
  "lineIndex" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "account" TEXT NOT NULL,
  "ownerUserId" TEXT,
  "debitNaira" INTEGER NOT NULL DEFAULT 0,
  "creditNaira" INTEGER NOT NULL DEFAULT 0,
  "dealId" TEXT,
  "paymentId" TEXT,
  "payoutId" TEXT,
  "externalRef" TEXT,
  "memo" TEXT,
  "createdBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinancialLedgerEntry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "FinancialLedgerEntry_journalRef_lineIndex_key"
  ON "FinancialLedgerEntry"("journalRef", "lineIndex");
CREATE INDEX IF NOT EXISTS "FinancialLedgerEntry_account_currency_idx"
  ON "FinancialLedgerEntry"("account", "currency");
CREATE INDEX IF NOT EXISTS "FinancialLedgerEntry_ownerUserId_account_idx"
  ON "FinancialLedgerEntry"("ownerUserId", "account");
CREATE INDEX IF NOT EXISTS "FinancialLedgerEntry_journalRef_idx"
  ON "FinancialLedgerEntry"("journalRef");

CREATE TABLE IF NOT EXISTS "SellerPayout" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "provider" TEXT NOT NULL DEFAULT 'FLUTTERWAVE',
  "kind" TEXT NOT NULL DEFAULT 'WITHDRAW',
  "amountNaira" INTEGER NOT NULL,
  "feeNaira" INTEGER NOT NULL DEFAULT 0,
  "totalDebitNaira" INTEGER NOT NULL,
  "bankCode" TEXT NOT NULL,
  "bankName" TEXT,
  "accountNumber" TEXT NOT NULL,
  "accountName" TEXT,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "reference" TEXT NOT NULL,
  "flutterwaveId" TEXT,
  "flutterwaveRef" TEXT,
  "dealId" TEXT,
  "paymentId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SellerPayout_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SellerPayout_reference_key"
  ON "SellerPayout"("reference");
CREATE INDEX IF NOT EXISTS "SellerPayout_userId_idx" ON "SellerPayout"("userId");
CREATE INDEX IF NOT EXISTS "SellerPayout_status_idx" ON "SellerPayout"("status");

CREATE TABLE IF NOT EXISTS "ReconciliationAlert" (
  "id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "reference" TEXT,
  "amountNaira" INTEGER,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "account" TEXT,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "resolvedAt" TIMESTAMP(3),
  "resolvedBy" TEXT,
  CONSTRAINT "ReconciliationAlert_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ReconciliationAlert_status_idx"
  ON "ReconciliationAlert"("status");
CREATE INDEX IF NOT EXISTS "ReconciliationAlert_type_reference_idx"
  ON "ReconciliationAlert"("type", "reference");

-- Row-level security: enable with no public policies. The backend connects
-- as the table owner / service role (bypasses RLS); anon/authenticated API
-- roles get no direct access to financial records.
ALTER TABLE "FinancialLedgerEntry" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SellerPayout" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReconciliationAlert" ENABLE ROW LEVEL SECURITY;
