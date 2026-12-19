-- AlterTable
ALTER TABLE `Task` ADD COLUMN `columnId` INTEGER NULL;

-- CreateTable
CREATE TABLE `BoardColumn` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(50) NOT NULL,
    `category` ENUM('TO_DO', 'IN_PROGRESS', 'DONE') NOT NULL DEFAULT 'TO_DO',
    `order` INTEGER NOT NULL DEFAULT 0,
    `projectId` INTEGER NOT NULL,

    INDEX `BoardColumn_projectId_order_idx`(`projectId`, `order`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Label` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(40) NOT NULL,
    `color` VARCHAR(20) NOT NULL,
    `projectId` INTEGER NOT NULL,

    UNIQUE INDEX `Label_projectId_name_key`(`projectId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TaskLabel` (
    `taskId` INTEGER NOT NULL,
    `labelId` INTEGER NOT NULL,

    INDEX `TaskLabel_labelId_idx`(`labelId`),
    PRIMARY KEY (`taskId`, `labelId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Task_columnId_order_idx` ON `Task`(`columnId`, `order`);

-- AddForeignKey
ALTER TABLE `Task` ADD CONSTRAINT `Task_columnId_fkey` FOREIGN KEY (`columnId`) REFERENCES `BoardColumn`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `BoardColumn` ADD CONSTRAINT `BoardColumn_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Label` ADD CONSTRAINT `Label_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `Project`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TaskLabel` ADD CONSTRAINT `TaskLabel_taskId_fkey` FOREIGN KEY (`taskId`) REFERENCES `Task`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TaskLabel` ADD CONSTRAINT `TaskLabel_labelId_fkey` FOREIGN KEY (`labelId`) REFERENCES `Label`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;


-- Give every existing project the three columns the board used to have
INSERT INTO `BoardColumn` (`name`, `category`, `order`, `projectId`)
SELECT c.`name`, c.`category`, c.`order`, p.`id`
FROM `Project` AS p
CROSS JOIN (
    SELECT 'To do' AS `name`, 'TO_DO' AS `category`, 0 AS `order`
    UNION ALL SELECT 'In progress', 'IN_PROGRESS', 1
    UNION ALL SELECT 'Done', 'DONE', 2
) AS c;

-- Put each task in the column of its status; its order already counts
-- within that status, so positions carry over unchanged
UPDATE `Task` AS t
JOIN `BoardColumn` AS c ON c.`projectId` = t.`projectId` AND c.`category` = t.`status`
SET t.`columnId` = c.`id`;
