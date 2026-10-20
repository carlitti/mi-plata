ALTER TABLE "users" ADD COLUMN "cashPlan" JSONB;
ALTER TABLE "expenses" ADD COLUMN "paymentMethod" TEXT NOT NULL DEFAULT 'cash';
ALTER TABLE "expenses" ADD COLUMN "paymentDueDate" DATE;
ALTER TABLE "expenses" ADD COLUMN "statementDate" DATE;
ALTER TABLE "expenses" ADD COLUMN "purchaseDate" DATE;
