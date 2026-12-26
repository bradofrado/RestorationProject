-- CreateTable
CREATE TABLE "public"."EssayDocument" (
    "pageId" TEXT NOT NULL,
    "draft" JSONB NOT NULL,
    "published" JSONB,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "EssayDocument_pkey" PRIMARY KEY ("pageId")
);

-- AddForeignKey
ALTER TABLE "public"."EssayDocument" ADD CONSTRAINT "EssayDocument_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "public"."Page"("id") ON DELETE CASCADE ON UPDATE CASCADE;

