-- AlterTable
ALTER TABLE "public"."TimelineCategory" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "public"."TimelineItem" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

