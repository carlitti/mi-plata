ALTER TABLE "expenses"
 ADD COLUMN "origin" TEXT NOT NULL DEFAULT 'legacy',
 ADD COLUMN "reconciliationStatus" TEXT NOT NULL DEFAULT 'confirmed',
 ADD COLUMN "purchaseGroupId" TEXT,
 ADD COLUMN "installmentNumber" INTEGER,
 ADD COLUMN "installmentCount" INTEGER,
 ADD COLUMN "cardRef" TEXT,
 ADD COLUMN "importKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
