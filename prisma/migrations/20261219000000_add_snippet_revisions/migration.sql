-- CreateTable
CREATE TABLE `SnippetRevision` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `snippetId` INTEGER NOT NULL,
    `number` INTEGER NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `code` TEXT NOT NULL,
    `language` VARCHAR(32) NULL,
    `restoredFrom` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `authorId` INTEGER NULL,

    UNIQUE INDEX `SnippetRevision_snippetId_number_key`(`snippetId`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `SnippetRevision` ADD CONSTRAINT `SnippetRevision_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SnippetRevision` ADD CONSTRAINT `SnippetRevision_snippetId_fkey` FOREIGN KEY (`snippetId`) REFERENCES `Snippet`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: every existing snippet starts its history with its current content as version 1
INSERT INTO `SnippetRevision` (`snippetId`, `number`, `name`, `description`, `code`, `language`, `createdAt`, `authorId`)
SELECT `id`, 1, `name`, `description`, `code`, `language`, `updatedAt`, `creatorId` FROM `Snippet`;
