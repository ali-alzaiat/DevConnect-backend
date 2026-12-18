-- AlterTable: existing rows become PRIVATE, which keeps today's access rules
ALTER TABLE `Article` ADD COLUMN `visibility` ENUM('PUBLIC', 'UNLISTED', 'PRIVATE') NOT NULL DEFAULT 'PRIVATE';

-- AlterTable
ALTER TABLE `Project` ADD COLUMN `visibility` ENUM('PUBLIC', 'UNLISTED', 'PRIVATE') NOT NULL DEFAULT 'PRIVATE';

-- AlterTable
ALTER TABLE `Snippet` ADD COLUMN `visibility` ENUM('PUBLIC', 'UNLISTED', 'PRIVATE') NOT NULL DEFAULT 'PRIVATE';

-- CreateIndex
CREATE INDEX `Article_visibility_createdAt_idx` ON `Article`(`visibility`, `createdAt`);

-- CreateIndex
CREATE INDEX `Project_visibility_updatedAt_idx` ON `Project`(`visibility`, `updatedAt`);

-- CreateIndex
CREATE INDEX `Snippet_visibility_createdAt_idx` ON `Snippet`(`visibility`, `createdAt`);
