-- 新增供应商无关的通用前置提示词；空字符串由应用层回退到默认提示词。
-- MySQL 5.7 的 TEXT 列不能带默认值，因此分三步添加。
ALTER TABLE `ai_template` ADD COLUMN `pre_prompt` TEXT NULL;
UPDATE `ai_template` SET `pre_prompt` = '' WHERE `pre_prompt` IS NULL;
ALTER TABLE `ai_template` MODIFY COLUMN `pre_prompt` TEXT NOT NULL;
