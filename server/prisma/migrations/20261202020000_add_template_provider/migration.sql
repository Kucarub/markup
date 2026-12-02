-- 模板显式指定 A4 生成使用的模型 provider。
ALTER TABLE `ai_template` ADD COLUMN `provider` VARCHAR(16) NOT NULL DEFAULT 'deepseek';

-- 已配置参考图的模板此前由服务端自动选择视觉模型，回填以保持行为一致。
UPDATE `ai_template` SET `provider` = 'zhipu' WHERE JSON_LENGTH(`reference_file_ids`) > 0;
