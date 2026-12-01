-- 记录生成任务实际使用的文本模型 provider/model，便于运营追溯。
ALTER TABLE `ai_generation_task`
  ADD COLUMN `provider` VARCHAR(32) NULL,
  ADD COLUMN `model` VARCHAR(64) NULL;
