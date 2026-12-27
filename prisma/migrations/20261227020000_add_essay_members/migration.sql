-- CreateEnum
CREATE TYPE "public"."EssayRole" AS ENUM ('OWNER', 'EDITOR', 'VIEWER');

-- AlterTable
ALTER TABLE "public"."EssayDocument" ADD COLUMN     "blockRevisions" JSONB;

-- CreateTable
CREATE TABLE "public"."EssayMember" (
    "pageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "public"."EssayRole" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EssayMember_pkey" PRIMARY KEY ("pageId","userId")
);

-- CreateTable
CREATE TABLE "public"."EssayInvite" (
    "id" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "public"."EssayRole" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "EssayInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EssayMember_userId_idx" ON "public"."EssayMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "EssayInvite_tokenHash_key" ON "public"."EssayInvite"("tokenHash");

-- CreateIndex
CREATE INDEX "EssayInvite_pageId_idx" ON "public"."EssayInvite"("pageId");

-- AddForeignKey
ALTER TABLE "public"."EssayMember" ADD CONSTRAINT "EssayMember_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "public"."Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."EssayMember" ADD CONSTRAINT "EssayMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."EssayInvite" ADD CONSTRAINT "EssayInvite_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "public"."Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Until now, everyone with the role edit could change every essay. This keeps
-- that for the essays that exist, so that nobody loses access.
INSERT INTO "public"."EssayMember" ("pageId", "userId", "role")
SELECT "Page"."id", "User"."id", 'OWNER'
FROM "public"."Page" CROSS JOIN "public"."User"
WHERE "User"."role" = 'edit';
