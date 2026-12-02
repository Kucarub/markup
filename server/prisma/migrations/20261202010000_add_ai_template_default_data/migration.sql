-- 模板测试生成使用的系统默认数据；按 scene 保存一份 JSON。
CREATE TABLE `ai_template_default_data` (
  `scene` VARCHAR(32) NOT NULL,
  `data` JSON NOT NULL,
  `updated_by` INT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`scene`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
