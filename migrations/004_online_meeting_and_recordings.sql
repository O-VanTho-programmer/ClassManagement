-- Migration 004: Online Classroom Meeting & Cloudinary Session Recordings

ALTER TABLE `teacher_clock_in`
  ADD COLUMN `IsOnline` TINYINT(1) NOT NULL DEFAULT 0 AFTER `VerificationMethod`,
  ADD COLUMN `MeetingProvider` VARCHAR(40) NULL AFTER `IsOnline`,
  ADD COLUMN `MeetingRoomName` VARCHAR(150) NULL AFTER `MeetingProvider`,
  ADD COLUMN `MeetingUrl` VARCHAR(500) NULL AFTER `MeetingRoomName`,
  ADD COLUMN `RecordingUrl` VARCHAR(500) NULL AFTER `MeetingUrl`,
  ADD COLUMN `RecordingPublicId` VARCHAR(255) NULL AFTER `RecordingUrl`,
  ADD COLUMN `RecordingDurationSec` INT NULL AFTER `RecordingPublicId`,
  ADD COLUMN `RecordedAt` DATETIME NULL AFTER `RecordingDurationSec`;
