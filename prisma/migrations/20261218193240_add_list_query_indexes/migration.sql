-- CreateIndex
CREATE INDEX `Article_authorId_createdAt_idx` ON `Article`(`authorId`, `createdAt`);

-- CreateIndex
CREATE INDEX `Project_ownerId_createdAt_idx` ON `Project`(`ownerId`, `createdAt`);

-- CreateIndex
CREATE INDEX `Snippet_creatorId_createdAt_idx` ON `Snippet`(`creatorId`, `createdAt`);

-- CreateIndex
CREATE INDEX `Task_projectId_status_idx` ON `Task`(`projectId`, `status`);
