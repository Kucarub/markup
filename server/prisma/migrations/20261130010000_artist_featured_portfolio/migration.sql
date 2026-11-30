-- 代表作：放在 artist 表，天然保证一个化妆师最多只有一个代表作；作品删除时自动置空
ALTER TABLE `artist` ADD COLUMN `featured_portfolio_id` INTEGER NULL;

CREATE UNIQUE INDEX `artist_featured_portfolio_id_key` ON `artist`(`featured_portfolio_id`);

ALTER TABLE `artist`
    ADD CONSTRAINT `artist_featured_portfolio_id_fkey`
    FOREIGN KEY (`featured_portfolio_id`) REFERENCES `artist_portfolio`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;
