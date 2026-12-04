-- 作品图人脸焦点检测结果（MediaPipe），失败或无人脸时为 NULL
ALTER TABLE `file_object` ADD COLUMN `face_focus` JSON NULL;
