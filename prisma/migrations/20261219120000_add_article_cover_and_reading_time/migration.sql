-- AlterTable
ALTER TABLE `Article` ADD COLUMN `coverImageKey` VARCHAR(255) NULL,
    ADD COLUMN `readingTimeMinutes` INTEGER NOT NULL DEFAULT 1;

-- Rough estimate for existing articles (words ~ spaces + line breaks, 220 per
-- minute); the exact value is calculated the next time each one is saved
UPDATE `Article`
SET `readingTimeMinutes` = GREATEST(
  1,
  ROUND(
    (CHAR_LENGTH(`content`) - CHAR_LENGTH(REPLACE(REPLACE(`content`, ' ', ''), '\n', '')) + 1) / 220
  )
);
