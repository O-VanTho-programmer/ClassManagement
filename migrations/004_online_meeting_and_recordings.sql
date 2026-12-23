-- Migration 004: Online Classroom Meeting & Cloudinary Session Recordings

ALTER TABLE `teacher_clock_in` ADD COLUMN `IsOnline` TINYINT(1) NOT NULL DEFAULT 0 AFTER `VerificationMethod`;
ALTER TABLE `teacher_clock_in` ADD COLUMN `MeetingProvider` VARCHAR(40) NULL AFTER `IsOnline`;
ALTER TABLE `teacher_clock_in` ADD COLUMN `MeetingRoomName` VARCHAR(150) NULL AFTER `MeetingProvider`;
ALTER TABLE `teacher_clock_in` ADD COLUMN `MeetingUrl` VARCHAR(500) NULL AFTER `MeetingRoomName`;
ALTER TABLE `teacher_clock_in` ADD COLUMN `RecordingUrl` VARCHAR(500) NULL AFTER `MeetingUrl`;
ALTER TABLE `teacher_clock_in` ADD COLUMN `RecordingPublicId` VARCHAR(255) NULL AFTER `RecordingUrl`;
ALTER TABLE `teacher_clock_in` ADD COLUMN `RecordingDurationSec` INT NULL AFTER `RecordingPublicId`;
ALTER TABLE `teacher_clock_in` ADD COLUMN `RecordedAt` DATETIME NULL AFTER `RecordingDurationSec`;
