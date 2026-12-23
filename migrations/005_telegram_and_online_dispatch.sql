-- Migration 005: Telegram Bot Integration & 15-Min Pre-Class Online Link Dispatch

ALTER TABLE `class` ADD COLUMN `TelegramChatId` VARCHAR(100) NULL AFTER `BillingIntervalMonths`;
ALTER TABLE `class` ADD COLUMN `AutoSendOnlineLink` TINYINT(1) NOT NULL DEFAULT 0 AFTER `TelegramChatId`;

ALTER TABLE `user` ADD COLUMN `TelegramUserId` VARCHAR(64) NULL AFTER `FaceImagePublicId`;
ALTER TABLE `user` ADD COLUMN `TelegramUsername` VARCHAR(100) NULL AFTER `TelegramUserId`;

ALTER TABLE `teacher_agent_config` ADD COLUMN `CanSendTelegramReminder` TINYINT(1) NOT NULL DEFAULT 1 AFTER `CanDraftLeaveRequest`;

CREATE TABLE IF NOT EXISTS `class_online_dispatch_log` (
  `DispatchId` INT NOT NULL AUTO_INCREMENT,
  `HubId` INT NOT NULL,
  `ClassId` INT NOT NULL,
  `SessionDate` DATE NOT NULL,
  `SessionStartTime` TIME NOT NULL,
  `SessionEndTime` TIME NOT NULL,
  `MeetingProvider` VARCHAR(40) NULL,
  `MeetingRoomName` VARCHAR(150) NULL,
  `MeetingUrl` VARCHAR(500) NOT NULL,
  `TelegramChatId` VARCHAR(100) NULL,
  `TelegramMessageId` VARCHAR(100) NULL,
  `SentAt` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`DispatchId`),
  UNIQUE KEY `uq_class_session_dispatch` (`ClassId`, `SessionDate`, `SessionStartTime`),
  INDEX `idx_codl_hub_date` (`HubId`, `SessionDate`),
  CONSTRAINT `fk_codl_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_codl_class` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
