CREATE TABLE "expense_changes" (
 "id" TEXT NOT NULL,
 "userId" UUID NOT NULL,
 "expenseId" TEXT NOT NULL,
 "action" TEXT NOT NULL,
 "before" JSONB NOT NULL,
 "after" JSONB,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "undoneAt" TIMESTAMP(3),
 CONSTRAINT "expense_changes_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "expense_changes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "expense_changes_userId_createdAt_idx" ON "expense_changes"("userId","createdAt");
