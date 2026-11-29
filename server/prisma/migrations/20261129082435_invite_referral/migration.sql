-- AlterTable
ALTER TABLE `user_auth` ADD COLUMN `invited_by_id` INTEGER NULL;

-- AddForeignKey
ALTER TABLE `user_auth` ADD CONSTRAINT `user_auth_invited_by_id_fkey` FOREIGN KEY (`invited_by_id`) REFERENCES `user_auth`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
