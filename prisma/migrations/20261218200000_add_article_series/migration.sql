-- AlterTable
ALTER TABLE `Article` ADD COLUMN `seriesId` INTEGER NULL,
    ADD COLUMN `seriesOrder` INTEGER NULL;

-- CreateTable
CREATE TABLE `ArticleSeries` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `authorId` INTEGER NOT NULL,

    INDEX `ArticleSeries_authorId_idx`(`authorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Article_seriesId_seriesOrder_idx` ON `Article`(`seriesId`, `seriesOrder`);

-- AddForeignKey
ALTER TABLE `Article` ADD CONSTRAINT `Article_seriesId_fkey` FOREIGN KEY (`seriesId`) REFERENCES `ArticleSeries`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArticleSeries` ADD CONSTRAINT `ArticleSeries_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

