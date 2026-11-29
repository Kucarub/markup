-- 积分功能上线前的历史用户没有 point_log，按当前积分为其补一条初始流水，
-- 保证「积分详情」页的余额与明细一致。已有流水的用户不受影响。
INSERT INTO `point_log` (`user_id`, `delta`, `balance`, `reason`, `created_at`)
SELECT u.`id`, u.`points`, u.`points`, '注册赠送（历史积分）', u.`created_at`
FROM `user_auth` u
LEFT JOIN `point_log` p ON p.`user_id` = u.`id`
WHERE p.`id` IS NULL AND u.`points` > 0;
