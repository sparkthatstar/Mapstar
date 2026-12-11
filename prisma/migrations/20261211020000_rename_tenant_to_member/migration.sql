-- Rename the TENANT role to MEMBER (enum value, stored values updated in place)
ALTER TYPE "UserRole" RENAME VALUE 'TENANT' TO 'MEMBER';

-- Rename the tenant service fee column to match
ALTER TABLE "FeeConfig" RENAME COLUMN "tenantServiceFeeNaira" TO "memberServiceFeeNaira";
