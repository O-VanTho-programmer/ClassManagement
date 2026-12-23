-- Migration 007: Per-Batch Queue Progress & Manual Batch Trigger for ai_grading_job
ALTER TABLE `ai_grading_job` MODIFY COLUMN `TriggerSource` ENUM('threshold_rule', 'agent_chat', 'manual_batch', 'manual_retry') NOT NULL DEFAULT 'threshold_rule';
ALTER TABLE `ai_grading_job` ADD COLUMN `TotalBatches` INT NOT NULL DEFAULT 1 AFTER `Threshold`;
ALTER TABLE `ai_grading_job` ADD COLUMN `CompletedBatches` INT NOT NULL DEFAULT 0 AFTER `TotalBatches`;
ALTER TABLE `ai_grading_job` ADD COLUMN `FailedBatches` INT NOT NULL DEFAULT 0 AFTER `CompletedBatches`;
ALTER TABLE `ai_grading_job` ADD COLUMN `QueueProvider` VARCHAR(30) NOT NULL DEFAULT 'vercel_queue' AFTER `FailedBatches`;
