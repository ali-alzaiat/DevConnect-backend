-- AlterTable: a fork points at the snippet it was copied from
ALTER TABLE `Snippet` ADD COLUMN `forkedFromId` INTEGER NULL;

-- CreateIndex
CREATE INDEX `Snippet_forkedFromId_idx` ON `Snippet`(`forkedFromId`);

-- AddForeignKey: deleting the original keeps the fork and clears the link
ALTER TABLE `Snippet` ADD CONSTRAINT `Snippet_forkedFromId_fkey` FOREIGN KEY (`forkedFromId`) REFERENCES `Snippet`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
