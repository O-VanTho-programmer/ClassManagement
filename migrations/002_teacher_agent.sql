-- Migration 002: Teacher Personal AI Agent ("ClassHub Copilot")
-- Safe to run multiple times (idempotent)

CREATE TABLE IF NOT EXISTS `teacher_agent_config` (
  `ConfigId` INT NOT NULL AUTO_INCREMENT,
  `HubId` INT NOT NULL,
  `UserId` INT NOT NULL,
  `AgentName` VARCHAR(100) NOT NULL DEFAULT 'ClassHub Copilot',
  `IsEnabled` TINYINT(1) NOT NULL DEFAULT 1,
  `CanReadClassesSchedule` TINYINT(1) NOT NULL DEFAULT 1,
  `CanReadHomework` TINYINT(1) NOT NULL DEFAULT 1,
  `CanReadNotifications` TINYINT(1) NOT NULL DEFAULT 1,
  `CanReadAttendanceGrades` TINYINT(1) NOT NULL DEFAULT 1,
  `CanTriggerAutoGrading` TINYINT(1) NOT NULL DEFAULT 1,
  `CanDraftLeaveRequest` TINYINT(1) NOT NULL DEFAULT 1,
  `AutoBriefingOnHubEnter` TINYINT(1) NOT NULL DEFAULT 1,
  `LastBriefingDate` DATE NULL,
  `AutoGradeEnabled` TINYINT(1) NOT NULL DEFAULT 0,
  `AutoGradeThreshold` INT NOT NULL DEFAULT 5,
  `AutoGradeClassIds` JSON NULL,
  `CreatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ConfigId`),
  UNIQUE KEY `uq_agent_hub_user` (`HubId`, `UserId`),
  CONSTRAINT `fk_tac_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_tac_user` FOREIGN KEY (`UserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `teacher_agent_conversation` (
  `ConversationId` INT NOT NULL AUTO_INCREMENT,
  `HubId` INT NOT NULL,
  `UserId` INT NOT NULL,
  `Title` VARCHAR(255) NOT NULL DEFAULT 'New Conversation',
  `CreatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ConversationId`),
  INDEX `idx_taconv_hub_user` (`HubId`, `UserId`, `UpdatedDate`),
  CONSTRAINT `fk_taconv_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_taconv_user` FOREIGN KEY (`UserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `teacher_agent_message` (
  `MessageId` INT NOT NULL AUTO_INCREMENT,
  `ConversationId` INT NOT NULL,
  `Role` ENUM('user', 'assistant') NOT NULL,
  `Content` MEDIUMTEXT NOT NULL,
  `PartsJson` LONGTEXT NULL,
  `CreatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`MessageId`),
  INDEX `idx_tam_conv` (`ConversationId`, `MessageId`),
  CONSTRAINT `fk_tam_conv` FOREIGN KEY (`ConversationId`) REFERENCES `teacher_agent_conversation` (`ConversationId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `teacher_agent_activity_log` (
  `LogId` INT NOT NULL AUTO_INCREMENT,
  `HubId` INT NOT NULL,
  `UserId` INT NOT NULL,
  `EventType` VARCHAR(50) NOT NULL,
  `Summary` VARCHAR(500) NOT NULL,
  `DetailsJson` JSON NULL,
  `Status` ENUM('Success', 'Skipped', 'Failed') NOT NULL DEFAULT 'Success',
  `CreatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`LogId`),
  INDEX `idx_taal_hub_user` (`HubId`, `UserId`, `CreatedDate`),
  CONSTRAINT `fk_taal_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_taal_user` FOREIGN KEY (`UserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
