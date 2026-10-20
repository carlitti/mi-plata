ALTER TABLE "expenses"
 ADD COLUMN "recurrencePaused" BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN "recurrenceResumeDate" DATE;
