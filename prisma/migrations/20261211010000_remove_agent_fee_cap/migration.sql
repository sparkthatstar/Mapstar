-- Remove the agent fee cap rule:
-- - the per-listing amount becomes a plain uncapped agent fee (data preserved)
-- - the FeeConfig percentage ceiling is dropped entirely
ALTER TABLE "Listing" RENAME COLUMN "agentFeeCap" TO "agentFee";

ALTER TABLE "FeeConfig" DROP COLUMN IF EXISTS "agentFeeCapPercent";
