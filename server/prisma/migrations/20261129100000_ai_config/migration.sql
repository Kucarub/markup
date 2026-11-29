-- CreateTable
CREATE TABLE `ai_config` (
    `id` INTEGER NOT NULL,
    `provider` VARCHAR(32) NOT NULL DEFAULT 'deepseek',
    `api_key_cipher` VARCHAR(512) NULL,
    `api_key_mask` VARCHAR(64) NULL,
    `base_url` VARCHAR(255) NOT NULL DEFAULT 'https://api.deepseek.com',
    `model` VARCHAR(64) NOT NULL DEFAULT 'deepseek-chat',
    `updated_by` INTEGER NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
