-- Migration 001: Student Parent Contacts & Teacher Leave Requests
-- Safe to run multiple times (idempotent)

CREATE TABLE IF NOT EXISTS `student_parent_contact` (
  `ContactId` INT NOT NULL AUTO_INCREMENT,
  `StudentId` INT NOT NULL,
  `Name` VARCHAR(100) NOT NULL,
  `ParentRole` ENUM('Father', 'Mother', 'Guardian', 'Other') NOT NULL DEFAULT 'Guardian',
  `ContactType` ENUM('Phone', 'Email') NOT NULL,
  `Contact` VARCHAR(255) NOT NULL,
  `IsPrimary` TINYINT(1) NOT NULL DEFAULT 0,
  `CreatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ContactId`),
  INDEX `idx_spc_student` (`StudentId`),
  INDEX `idx_spc_student_type` (`StudentId`, `ContactType`),
  CONSTRAINT `fk_spc_student`
    FOREIGN KEY (`StudentId`) REFERENCES `student` (`StudentId`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `teacher_leave_request` (
  `LeaveRequestId` INT NOT NULL AUTO_INCREMENT,
  `HubId` INT NOT NULL,
  `ClassId` INT NOT NULL,
  `TeacherUserId` INT NOT NULL,
  `LeaveDate` DATE NOT NULL,
  `DayOfWeek` VARCHAR(20) NOT NULL,
  `StartTime` TIME NOT NULL,
  `EndTime` TIME NOT NULL,
  `Reason` TEXT NOT NULL,
  `CompensationType` ENUM('ExtendCycle', 'MakeupSession') NOT NULL DEFAULT 'ExtendCycle',
  `ProposedMakeupDate` DATE NULL,
  `ProposedMakeupStartTime` TIME NULL,
  `ProposedMakeupEndTime` TIME NULL,
  `AffectedCycleNumber` INT NULL,
  `ExtendedDays` INT NOT NULL DEFAULT 0,
  `Status` ENUM('Pending', 'Approved', 'Rejected') NOT NULL DEFAULT 'Pending',
  `ReviewedByUserId` INT NULL,
  `ReviewNote` TEXT NULL,
  `ReviewedAt` DATETIME NULL,
  `CreatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`LeaveRequestId`),
  INDEX `idx_tlr_hub_status` (`HubId`, `Status`),
  INDEX `idx_tlr_teacher` (`TeacherUserId`),
  INDEX `idx_tlr_class_status` (`ClassId`, `Status`),
  INDEX `idx_tlr_hub_date` (`HubId`, `LeaveDate`),
  CONSTRAINT `fk_tlr_hub`
    FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_tlr_class`
    FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_tlr_teacher`
    FOREIGN KEY (`TeacherUserId`) REFERENCES `user` (`UserId`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_tlr_reviewer`
    FOREIGN KEY (`ReviewedByUserId`) REFERENCES `user` (`UserId`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Allow EndDate to be NULL so classes can recur continuously until manually finished by Owner
ALTER TABLE `class` MODIFY COLUMN `EndDate` DATE NULL;
