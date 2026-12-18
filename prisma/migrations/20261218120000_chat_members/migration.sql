-- CreateTable
CREATE TABLE `ChatMember` (
    `chatId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `joinedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastReadAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ChatMember_userId_idx`(`userId`),
    PRIMARY KEY (`chatId`, `userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Copy existing memberships from the implicit join table (A = Chat.id, B = User.id)
INSERT INTO `ChatMember` (`chatId`, `userId`)
SELECT `A`, `B` FROM `_UserChats`;

-- DropForeignKey
ALTER TABLE `_UserChats` DROP FOREIGN KEY `_UserChats_A_fkey`;

-- DropForeignKey
ALTER TABLE `_UserChats` DROP FOREIGN KEY `_UserChats_B_fkey`;

-- DropTable
DROP TABLE `_UserChats`;

-- AlterTable
ALTER TABLE `Message` MODIFY `content` TEXT NOT NULL;

-- CreateIndex
CREATE INDEX `Message_chatId_id_idx` ON `Message`(`chatId`, `id`);

-- CreateIndex
CREATE INDEX `Message_chatId_createdAt_idx` ON `Message`(`chatId`, `createdAt`);

-- AddForeignKey
ALTER TABLE `ChatMember` ADD CONSTRAINT `ChatMember_chatId_fkey` FOREIGN KEY (`chatId`) REFERENCES `Chat`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ChatMember` ADD CONSTRAINT `ChatMember_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
