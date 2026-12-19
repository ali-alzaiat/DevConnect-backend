-- AlterTable: existing articles stay PUBLISHED, so nothing disappears
ALTER TABLE `Article` ADD COLUMN `status` ENUM('DRAFT', 'SCHEDULED', 'PUBLISHED') NOT NULL DEFAULT 'PUBLISHED',
    ADD COLUMN `publishAt` DATETIME(3) NULL,
    ADD COLUMN `publishedAt` DATETIME(3) NULL;

-- Backfill: existing articles went live when they were created
UPDATE `Article` SET `publishedAt` = `createdAt` WHERE `publishedAt` IS NULL;

-- CreateIndex
CREATE INDEX `Article_status_publishedAt_idx` ON `Article`(`status`, `publishedAt`);

-- CreateIndex
CREATE INDEX `Article_status_publishAt_idx` ON `Article`(`status`, `publishAt`);
