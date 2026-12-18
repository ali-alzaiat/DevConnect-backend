-- AlterTable
ALTER TABLE `User` ADD COLUMN `avatarUrl` VARCHAR(500) NULL,
    ADD COLUMN `githubId` VARCHAR(32) NULL,
    ADD COLUMN `githubUsername` VARCHAR(39) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `User_githubId_key` ON `User`(`githubId`);
