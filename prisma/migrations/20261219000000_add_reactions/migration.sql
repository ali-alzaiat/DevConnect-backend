-- CreateTable
CREATE TABLE `ArticleReaction` (
    `articleId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `type` ENUM('LIKE', 'INSIGHTFUL', 'FIRE') NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ArticleReaction_userId_idx`(`userId`),
    PRIMARY KEY (`articleId`, `userId`, `type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SnippetReaction` (
    `snippetId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `type` ENUM('LIKE', 'INSIGHTFUL', 'FIRE') NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SnippetReaction_userId_idx`(`userId`),
    PRIMARY KEY (`snippetId`, `userId`, `type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ReactionNotice` (
    `targetType` ENUM('ARTICLE', 'SNIPPET') NOT NULL,
    `targetId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `type` ENUM('LIKE', 'INSIGHTFUL', 'FIRE') NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`targetType`, `targetId`, `userId`, `type`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ArticleReaction` ADD CONSTRAINT `ArticleReaction_articleId_fkey` FOREIGN KEY (`articleId`) REFERENCES `Article`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ArticleReaction` ADD CONSTRAINT `ArticleReaction_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SnippetReaction` ADD CONSTRAINT `SnippetReaction_snippetId_fkey` FOREIGN KEY (`snippetId`) REFERENCES `Snippet`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SnippetReaction` ADD CONSTRAINT `SnippetReaction_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
