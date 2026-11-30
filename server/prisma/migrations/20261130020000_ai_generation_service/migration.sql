-- AI 编排服务：ai_config 改为 provider 多行，新增模板/任务表与 trace 字段。

ALTER TABLE `ai_config`
    MODIFY COLUMN `id` INTEGER NOT NULL AUTO_INCREMENT,
    ADD UNIQUE INDEX `ai_config_provider_key`(`provider`);

ALTER TABLE `ai_usage_log`
    ADD COLUMN `task_id` VARCHAR(64) NULL,
    ADD COLUMN `template_version` VARCHAR(64) NULL,
    ADD INDEX `ai_usage_log_task_id_created_at_idx`(`task_id`, `created_at`);

CREATE TABLE `ai_template` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(64) NOT NULL,
    `scene` VARCHAR(32) NOT NULL,
    `name` VARCHAR(64) NOT NULL,
    `version` INTEGER NOT NULL,
    `prompt` TEXT NOT NULL,
    `reference_file_ids` JSON NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ai_template_code_version_key`(`code`, `version`),
    INDEX `ai_template_scene_enabled_idx`(`scene`, `enabled`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ai_generation_task` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `scene` VARCHAR(32) NOT NULL,
    `template_version` VARCHAR(64) NULL,
    `idempotency_key` VARCHAR(128) NOT NULL,
    `input_snapshot` JSON NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'queued',
    `step` VARCHAR(16) NULL,
    `result_file_ids` JSON NULL,
    `tokens` INTEGER NOT NULL DEFAULT 0,
    `latency_ms` INTEGER NOT NULL DEFAULT 0,
    `error` TEXT NULL,
    `trace_id` VARCHAR(64) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ai_generation_task_user_id_idempotency_key_key`(`user_id`, `idempotency_key`),
    INDEX `ai_generation_task_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `ai_generation_task_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `ai_generation_task`
    ADD CONSTRAINT `ai_generation_task_user_id_fkey`
    FOREIGN KEY (`user_id`) REFERENCES `user_auth`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
