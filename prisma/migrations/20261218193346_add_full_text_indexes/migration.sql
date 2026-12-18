-- CreateIndex
CREATE FULLTEXT INDEX `Article_title_description_content_idx` ON `Article`(`title`, `description`, `content`);

-- CreateIndex
CREATE FULLTEXT INDEX `Article_title_idx` ON `Article`(`title`);

-- CreateIndex
CREATE FULLTEXT INDEX `Project_title_description_idx` ON `Project`(`title`, `description`);

-- CreateIndex
CREATE FULLTEXT INDEX `Project_title_idx` ON `Project`(`title`);

-- CreateIndex
CREATE FULLTEXT INDEX `Snippet_name_description_code_idx` ON `Snippet`(`name`, `description`, `code`);

-- CreateIndex
CREATE FULLTEXT INDEX `Snippet_name_idx` ON `Snippet`(`name`);

-- CreateIndex
CREATE FULLTEXT INDEX `User_name_idx` ON `User`(`name`);
