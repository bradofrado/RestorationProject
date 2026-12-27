-- CreateEnum
CREATE TYPE "FeedbackKind" AS ENUM ('missing_capability', 'workaround', 'confusing', 'error', 'suggestion');

-- CreateTable
CREATE TABLE "Feedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "clientName" TEXT,
    "kind" "FeedbackKind" NOT NULL,
    "goal" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "toolsTried" TEXT[],
    "blocked" BOOLEAN NOT NULL,
    "fromUser" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Feedback_createdAt_idx" ON "Feedback"("createdAt");

-- CreateIndex
CREATE INDEX "Feedback_userId_createdAt_idx" ON "Feedback"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

