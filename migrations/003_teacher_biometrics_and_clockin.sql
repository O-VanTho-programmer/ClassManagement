-- Migration 003: Teacher Face Biometrics & Clock-In Attendance
-- Note: user table FaceDescriptor/FaceImageUrl/FaceImagePublicId columns are added idempotently by the runner if missing.

CREATE TABLE IF NOT EXISTS `teacher_clock_in` (
  `ClockInId` INT NOT NULL AUTO_INCREMENT,
  `HubId` INT NOT NULL,
  `ClassId` INT NOT NULL,
  `TeacherUserId` INT NOT NULL,
  `SessionDate` DATE NOT NULL,
  `DayOfWeek` VARCHAR(20) NOT NULL,
  `SessionStartTime` TIME NOT NULL,
  `SessionEndTime` TIME NOT NULL,
  `ClockInTime` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `Status` ENUM('OnTime', 'Late') NOT NULL DEFAULT 'OnTime',
  `VerificationMethod` ENUM('FaceBiometric') NOT NULL DEFAULT 'FaceBiometric',
  `MatchDistance` DECIMAL(5,4) NULL,
  `Notes` VARCHAR(255) NULL,
  `CreatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`ClockInId`),
  UNIQUE KEY `uq_teacher_session_clockin` (`ClassId`, `TeacherUserId`, `SessionDate`, `SessionStartTime`),
  INDEX `idx_tci_hub_date` (`HubId`, `SessionDate`),
  INDEX `idx_tci_teacher` (`TeacherUserId`, `SessionDate`),
  CONSTRAINT `fk_tci_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_tci_class` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE,
  CONSTRAINT `fk_tci_teacher` FOREIGN KEY (`TeacherUserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
