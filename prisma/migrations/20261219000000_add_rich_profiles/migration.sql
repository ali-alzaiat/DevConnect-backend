-- AlterTable
ALTER TABLE `User` ADD COLUMN `bio` TEXT NULL,
    ADD COLUMN `githubUrl` VARCHAR(300) NULL,
    ADD COLUMN `linkedinUrl` VARCHAR(300) NULL,
    ADD COLUMN `location` VARCHAR(100) NULL,
    ADD COLUMN `skills` JSON NULL,
    ADD COLUMN `websiteUrl` VARCHAR(300) NULL;

-- AlterTable
ALTER TABLE `Task` ADD COLUMN `completedAt` DATETIME(3) NULL;

-- CreateTable
CREATE TABLE `UserAvatar` (
    `userId` INTEGER NOT NULL,
    `data` MEDIUMBLOB NOT NULL,
    `mimeType` VARCHAR(32) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProfilePin` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `kind` ENUM('ARTICLE', 'SNIPPET', 'PROJECT') NOT NULL,
    `itemId` INTEGER NOT NULL,
    `position` INTEGER NOT NULL,

    INDEX `ProfilePin_userId_position_idx`(`userId`, `position`),
    UNIQUE INDEX `ProfilePin_userId_kind_itemId_key`(`userId`, `kind`, `itemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Task_assigneeId_completedAt_idx` ON `Task`(`assigneeId`, `completedAt`);

-- AddForeignKey
ALTER TABLE `UserAvatar` ADD CONSTRAINT `UserAvatar_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProfilePin` ADD CONSTRAINT `ProfilePin_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

