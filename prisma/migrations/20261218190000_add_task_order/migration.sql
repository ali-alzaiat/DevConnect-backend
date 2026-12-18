-- AlterTable
ALTER TABLE `Task` ADD COLUMN `order` INTEGER NOT NULL DEFAULT 0;

-- Give existing tasks a position in their column, oldest first
UPDATE `Task` AS t
JOIN (
    SELECT `id`, ROW_NUMBER() OVER (PARTITION BY `projectId`, `status` ORDER BY `id`) - 1 AS `position`
    FROM `Task`
) AS ranked ON ranked.`id` = t.`id`
SET t.`order` = ranked.`position`;

-- CreateIndex
CREATE INDEX `Task_projectId_status_order_idx` ON `Task`(`projectId`, `status`, `order`);
