-- CreateEnum
CREATE TYPE "public"."ChangeStatus" AS ENUM ('PENDING', 'APPLIED', 'REJECTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "public"."ChangeVia" AS ENUM ('WEBSITE', 'MCP', 'SYSTEM');

-- CreateTable
CREATE TABLE "public"."Change" (
    "id" TEXT NOT NULL,
    "status" "public"."ChangeStatus" NOT NULL,
    "via" "public"."ChangeVia" NOT NULL,
    "clientName" TEXT,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "reason" TEXT,
    "authorId" TEXT,
    "authorName" TEXT NOT NULL,
    "reviewerId" TEXT,
    "reviewNote" TEXT,
    "undoesId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "Change_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."ChangeEntry" (
    "id" TEXT NOT NULL,
    "changeId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "op" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB NOT NULL,
    "submitted" JSONB,
    "evidence" JSONB,

    CONSTRAINT "ChangeEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Change_undoesId_key" ON "public"."Change"("undoesId");

-- CreateIndex
CREATE INDEX "Change_status_createdAt_idx" ON "public"."Change"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Change_authorId_createdAt_idx" ON "public"."Change"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "ChangeEntry_entityType_entityId_idx" ON "public"."ChangeEntry"("entityType", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "ChangeEntry_changeId_seq_key" ON "public"."ChangeEntry"("changeId", "seq");

-- AddForeignKey
ALTER TABLE "public"."Change" ADD CONSTRAINT "Change_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Change" ADD CONSTRAINT "Change_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Change" ADD CONSTRAINT "Change_undoesId_fkey" FOREIGN KEY ("undoesId") REFERENCES "public"."Change"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."ChangeEntry" ADD CONSTRAINT "ChangeEntry_changeId_fkey" FOREIGN KEY ("changeId") REFERENCES "public"."Change"("id") ON DELETE CASCADE ON UPDATE CASCADE;

