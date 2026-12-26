-- Mapstar email OTP tables and verification flag.
-- Idempotent and safe to run on every deploy via
-- scripts/apply-email-otp-schema.mjs. Existing accounts are grandfathered as
-- email-verified; only newly registered accounts start unverified.

CREATE TABLE IF NOT EXISTS "EmailOtp" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailOtp_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "EmailOtp_email_purpose_createdAt_idx"
    ON "EmailOtp"("email", "purpose", "createdAt");

CREATE INDEX IF NOT EXISTS "EmailOtp_expiresAt_idx"
    ON "EmailOtp"("expiresAt");

ALTER TABLE "User"
    ADD COLUMN IF NOT EXISTS "emailVerified" BOOLEAN NOT NULL DEFAULT true;
