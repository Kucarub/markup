-- 后台导航菜单：名称 / 排序 / 父子级关系可配置
CREATE TABLE `admin_menu` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(64) NOT NULL,
    `parent_id` INTEGER NULL,
    `name` VARCHAR(32) NOT NULL,
    `path` VARCHAR(128) NULL,
    `icon` VARCHAR(64) NULL,
    `roles` VARCHAR(128) NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`),
    UNIQUE INDEX `admin_menu_code_key`(`code`),
    INDEX `admin_menu_parent_id_sort_idx`(`parent_id`, `sort`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `admin_menu`
    ADD CONSTRAINT `admin_menu_parent_id_fkey`
    FOREIGN KEY (`parent_id`) REFERENCES `admin_menu`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- 默认菜单树：系统设置为目录，AI 配置 / 审核日志 / 菜单管理为其子菜单
INSERT INTO `admin_menu` (`id`, `code`, `parent_id`, `name`, `path`, `roles`, `sort`, `created_at`, `updated_at`) VALUES
    (1, 'dashboard', NULL, '数据看板', '/dashboard', 'super,admin,auditor', 10, NOW(3), NOW(3)),
    (2, 'artist-audit', NULL, '化妆师审核', '/audit/artists', 'super,admin,auditor', 20, NOW(3), NOW(3)),
    (3, 'users', NULL, '用户管理', '/users', 'super,admin,auditor', 30, NOW(3), NOW(3)),
    (4, 'points', NULL, '积分管理', '/points', 'super,admin,auditor', 40, NOW(3), NOW(3)),
    (5, 'demands', NULL, '需求管理', '/demands', 'super,admin,auditor', 50, NOW(3), NOW(3)),
    (6, 'orders', NULL, '服务记录', '/orders', 'super,admin,auditor', 60, NOW(3), NOW(3)),
    (7, 'portfolios', NULL, '作品管理', '/portfolios', 'super,admin,auditor', 70, NOW(3), NOW(3)),
    (8, 'reports', NULL, '举报处理', '/reports', 'super,admin,auditor', 80, NOW(3), NOW(3)),
    (9, 'feedbacks', NULL, '意见反馈', '/feedbacks', 'super,admin,auditor', 90, NOW(3), NOW(3)),
    (10, 'system', NULL, '系统设置', NULL, 'super,admin,auditor', 100, NOW(3), NOW(3));

INSERT INTO `admin_menu` (`id`, `code`, `parent_id`, `name`, `path`, `roles`, `sort`, `created_at`, `updated_at`) VALUES
    (11, 'ai-config', 10, 'AI 模型配置', '/ai-config', 'super,admin,auditor', 10, NOW(3), NOW(3)),
    (12, 'audit-logs', 10, '审核日志', '/logs', 'super,admin,auditor', 20, NOW(3), NOW(3)),
    (13, 'menus', 10, '菜单管理', '/menus', 'super,admin,auditor', 30, NOW(3), NOW(3));
