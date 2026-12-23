-- ClassHub / TutorDesk Cloud MySQL Schema
-- Compatible with MySQL 8.0, TiDB Cloud Serverless, and Aiven MySQL

SET FOREIGN_KEY_CHECKS = 0;

-- Table: class
CREATE TABLE IF NOT EXISTS `class` (
  `ClassId` int NOT NULL AUTO_INCREMENT,
  `Name` varchar(45) NOT NULL,
  `StartDate` date NOT NULL,
  `EndDate` date DEFAULT NULL,
  `TeacherUserId` int NOT NULL,
  `AssistantUserId` int DEFAULT NULL,
  `Status` enum('Active','Finished') NOT NULL DEFAULT 'Active',
  `Base` varchar(100) DEFAULT NULL,
  `Tuition` decimal(15,0) NOT NULL,
  `TuitionType` enum('Monthly','Quarter','Course','Flexible') NOT NULL,
  `Subject` varchar(255) NOT NULL,
  `HubId` int NOT NULL,
  `BillingIntervalMonths` int DEFAULT NULL,
  `TelegramChatId` varchar(64) DEFAULT NULL,
  `AutoSendOnlineLink` tinyint(1) NOT NULL DEFAULT '0',
  PRIMARY KEY (`ClassId`),
  KEY `fk_class_teacher_idx` (`TeacherUserId`),
  KEY `fk_class_assistant_idx` (`AssistantUserId`),
  KEY `fk_class_hub_idx` (`HubId`),
  CONSTRAINT `fk_class_assistant` FOREIGN KEY (`AssistantUserId`) REFERENCES `user` (`UserId`),
  CONSTRAINT `fk_class_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`),
  CONSTRAINT `fk_class_teacher` FOREIGN KEY (`TeacherUserId`) REFERENCES `user` (`UserId`)
) ENGINE=InnoDB AUTO_INCREMENT=10 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: class_grade_weight
CREATE TABLE IF NOT EXISTS `class_grade_weight` (
  `ClassId` int NOT NULL,
  `Category` varchar(50) NOT NULL,
  `Weight` decimal(5,2) NOT NULL,
  PRIMARY KEY (`ClassId`,`Category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: class_homework
CREATE TABLE IF NOT EXISTS `class_homework` (
  `ClassHomeworkId` int NOT NULL AUTO_INCREMENT,
  `ClassId` int NOT NULL,
  `HomeworkId` int NOT NULL,
  `DueDate` date NOT NULL,
  `AssignedDate` date NOT NULL,
  `PublicIdForm` varchar(5) NOT NULL,
  `IsFaceAuthEnabled` tinyint NOT NULL DEFAULT '0',
  `Type` varchar(45) DEFAULT 'Homework',
  PRIMARY KEY (`ClassHomeworkId`),
  UNIQUE KEY `PublicIdForm_UNIQUE` (`PublicIdForm`),
  KEY `fk_homeworkclass_homework_idx` (`HomeworkId`),
  KEY `fk_homeworkclass_class_idx` (`ClassId`),
  CONSTRAINT `fk_homeworkclass_class` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_homeworkclass_homework` FOREIGN KEY (`HomeworkId`) REFERENCES `homework` (`HomeworkId`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=22 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: class_student
CREATE TABLE IF NOT EXISTS `class_student` (
  `ClassStudentId` int NOT NULL AUTO_INCREMENT,
  `ClassId` int NOT NULL,
  `StudentId` int NOT NULL,
  `EnrollDate` date DEFAULT NULL,
  PRIMARY KEY (`ClassStudentId`),
  UNIQUE KEY `uniq_class_student` (`ClassId`,`StudentId`),
  KEY `fk_class_idx` (`ClassId`),
  KEY `fk_class_student_idx` (`StudentId`),
  CONSTRAINT `fk_class` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_class_student` FOREIGN KEY (`StudentId`) REFERENCES `student` (`StudentId`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=64 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: homework
CREATE TABLE IF NOT EXISTS `homework` (
  `HomeworkId` int NOT NULL AUTO_INCREMENT,
  `HubId` int NOT NULL,
  `Title` varchar(255) DEFAULT NULL,
  `Content` text,
  `CreatedByUserId` int NOT NULL,
  `CreatedDate` datetime DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` datetime DEFAULT NULL,
  `AnswerKey` text,
  PRIMARY KEY (`HomeworkId`),
  KEY `fk_homework_hub_idx` (`HubId`),
  KEY `fk_homework_createdbyuser_idx` (`CreatedByUserId`),
  CONSTRAINT `fk_homework_createdbyuser` FOREIGN KEY (`CreatedByUserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_homework_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=13 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: hub
CREATE TABLE IF NOT EXISTS `hub` (
  `HubId` int NOT NULL AUTO_INCREMENT,
  `Name` varchar(45) NOT NULL,
  `Description` varchar(45) DEFAULT NULL,
  `IsDeleted` tinyint DEFAULT '0',
  PRIMARY KEY (`HubId`),
  UNIQUE KEY `Name_UNIQUE` (`Name`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: hub_permissions
CREATE TABLE IF NOT EXISTS `hub_permissions` (
  `HubRoleId` int NOT NULL,
  `PermissionId` int NOT NULL,
  PRIMARY KEY (`HubRoleId`,`PermissionId`),
  KEY `fk_hubpermissions_hubrole_idx` (`HubRoleId`),
  KEY `fk_hubpermissions_permissions_idx` (`PermissionId`),
  CONSTRAINT `fk_hubpermissions_hubrole` FOREIGN KEY (`HubRoleId`) REFERENCES `hub_role` (`HubRoleId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_hubpermissions_permissions` FOREIGN KEY (`PermissionId`) REFERENCES `permissions` (`PermissionId`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: hub_role
CREATE TABLE IF NOT EXISTS `hub_role` (
  `HubRoleId` int NOT NULL AUTO_INCREMENT,
  `HubId` int NOT NULL,
  `UserId` int NOT NULL,
  `Role` enum('Master','Member','Owner','Assistant','Teacher') NOT NULL,
  `IsOwner` tinyint DEFAULT '0',
  PRIMARY KEY (`HubRoleId`),
  KEY `fk_hub_idx` (`HubId`),
  KEY `fk_hub_teacher_idx` (`UserId`),
  CONSTRAINT `fk_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`),
  CONSTRAINT `fk_hub_teacher` FOREIGN KEY (`UserId`) REFERENCES `user` (`UserId`)
) ENGINE=InnoDB AUTO_INCREMENT=11 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: invoice
CREATE TABLE IF NOT EXISTS `invoice` (
  `InvoiceId` int NOT NULL AUTO_INCREMENT,
  `ClassId` int DEFAULT NULL,
  `StudentId` int NOT NULL,
  `IsPaid` tinyint NOT NULL,
  `Version` int NOT NULL,
  `Amount` decimal(15,0) NOT NULL,
  `DueDate` date NOT NULL,
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`InvoiceId`),
  KEY `fk_invoice_class_idx` (`ClassId`),
  KEY `fk_invoice_student` (`StudentId`),
  CONSTRAINT `fk_invoice_class` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_invoice_student` FOREIGN KEY (`StudentId`) REFERENCES `student` (`StudentId`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=42 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: notification
CREATE TABLE IF NOT EXISTS `notification` (
  `NotificationId` int NOT NULL AUTO_INCREMENT,
  `HubId` int NOT NULL,
  `ClassId` int DEFAULT NULL,
  `SenderUserId` int DEFAULT NULL,
  `Title` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `Snippet` varchar(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `Content` text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `Category` enum('homework','class','system') CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `Type` varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  `DeepLink` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `CreatedDate` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`NotificationId`),
  KEY `HubId` (`HubId`),
  KEY `ClassId` (`ClassId`),
  KEY `SenderUserId` (`SenderUserId`),
  CONSTRAINT `notification_ibfk_1` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `notification_ibfk_2` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE,
  CONSTRAINT `notification_ibfk_3` FOREIGN KEY (`SenderUserId`) REFERENCES `user` (`UserId`) ON DELETE SET NULL
) ENGINE=InnoDB AUTO_INCREMENT=16 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: notification_recipient
CREATE TABLE IF NOT EXISTS `notification_recipient` (
  `NotificationRecipientId` int NOT NULL AUTO_INCREMENT,
  `NotificationId` int NOT NULL,
  `RecipientUserId` int NOT NULL,
  `IsRead` tinyint DEFAULT '0',
  `IsStarred` tinyint DEFAULT '0',
  `IsDeleted` tinyint DEFAULT '0',
  `ReadDate` datetime DEFAULT NULL,
  `DeletedDate` datetime DEFAULT NULL,
  `CreatedDate` datetime DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`NotificationRecipientId`),
  UNIQUE KEY `idx_recipient_notification` (`RecipientUserId`,`NotificationId`),
  KEY `NotificationId` (`NotificationId`),
  CONSTRAINT `notification_recipient_ibfk_1` FOREIGN KEY (`NotificationId`) REFERENCES `notification` (`NotificationId`) ON DELETE CASCADE,
  CONSTRAINT `notification_recipient_ibfk_2` FOREIGN KEY (`RecipientUserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=38 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: payment_order
CREATE TABLE IF NOT EXISTS `payment_order` (
  `PaymentOrderId` int NOT NULL AUTO_INCREMENT,
  `OrderCode` varchar(32) NOT NULL,
  `StudentId` int NOT NULL,
  `HubId` int NOT NULL,
  `TotalAmount` decimal(15,0) NOT NULL,
  `Status` enum('Pending','Completed','Failed','Cancelled') NOT NULL DEFAULT 'Pending',
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`PaymentOrderId`),
  UNIQUE KEY `uniq_order_code` (`OrderCode`),
  KEY `fk_payment_order_student_idx` (`StudentId`),
  KEY `fk_payment_order_hub_idx` (`HubId`),
  CONSTRAINT `fk_payment_order_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_payment_order_student` FOREIGN KEY (`StudentId`) REFERENCES `student` (`StudentId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=15 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: payment_order_item
CREATE TABLE IF NOT EXISTS `payment_order_item` (
  `PaymentOrderItemId` int NOT NULL AUTO_INCREMENT,
  `PaymentOrderId` int NOT NULL,
  `InvoiceId` int NOT NULL,
  `Amount` decimal(15,0) NOT NULL,
  PRIMARY KEY (`PaymentOrderItemId`),
  KEY `fk_order_item_order_idx` (`PaymentOrderId`),
  KEY `fk_order_item_invoice_idx` (`InvoiceId`),
  CONSTRAINT `fk_order_item_invoice` FOREIGN KEY (`InvoiceId`) REFERENCES `invoice` (`InvoiceId`) ON DELETE CASCADE,
  CONSTRAINT `fk_order_item_order` FOREIGN KEY (`PaymentOrderId`) REFERENCES `payment_order` (`PaymentOrderId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=20 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: permissions
CREATE TABLE IF NOT EXISTS `permissions` (
  `PermissionId` int NOT NULL AUTO_INCREMENT,
  `Code` varchar(45) NOT NULL,
  `Description` text,
  PRIMARY KEY (`PermissionId`),
  UNIQUE KEY `Code_UNIQUE` (`Code`)
) ENGINE=InnoDB AUTO_INCREMENT=50 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: record_attendance
CREATE TABLE IF NOT EXISTS `record_attendance` (
  `RecordAttendanceId` int NOT NULL AUTO_INCREMENT,
  `Present` enum('Present','Absent','Excused','Late','Unchecked') NOT NULL,
  `Score` int DEFAULT NULL,
  `IsFinishHomework` tinyint DEFAULT NULL,
  `Comment` text,
  `StudentId` int NOT NULL,
  `ClassId` int NOT NULL,
  `AttendanceDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`RecordAttendanceId`),
  UNIQUE KEY `unique_student_date_class` (`StudentId`,`ClassId`,`AttendanceDate`),
  KEY `fk_record_student_idx` (`StudentId`),
  KEY `fk_record_class_idx` (`ClassId`),
  CONSTRAINT `fk_record_class` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_record_student` FOREIGN KEY (`StudentId`) REFERENCES `student` (`StudentId`) ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=27 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: schedule
CREATE TABLE IF NOT EXISTS `schedule` (
  `ScheduleId` int NOT NULL AUTO_INCREMENT,
  `DaysOfWeek` enum('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday') NOT NULL,
  `StartTime` time NOT NULL,
  `EndTime` time NOT NULL,
  `ClassId` int NOT NULL,
  PRIMARY KEY (`ScheduleId`),
  KEY `fk_class_schedule_idx` (`ClassId`),
  CONSTRAINT `fk_class_schedule` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=21 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: student
CREATE TABLE IF NOT EXISTS `student` (
  `StudentId` int NOT NULL AUTO_INCREMENT,
  `Name` varchar(45) NOT NULL,
  `DateOfBirth` date DEFAULT NULL,
  `EnrollDate` date DEFAULT NULL,
  `Status` enum('Studying','Finished') DEFAULT 'Studying',
  `HubId` int NOT NULL,
  `FaceDescriptor` json DEFAULT NULL,
  `FaceImageUrl` text,
  `FaceImagePublicId` text,
  PRIMARY KEY (`StudentId`),
  KEY `fk_student_hub_idx` (`HubId`)
) ENGINE=InnoDB AUTO_INCREMENT=34 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: student_homework
CREATE TABLE IF NOT EXISTS `student_homework` (
  `StudentHomeworkId` int NOT NULL AUTO_INCREMENT,
  `ClassHomeworkId` int NOT NULL,
  `StudentId` int NOT NULL,
  `SubmittedDate` datetime DEFAULT NULL,
  `Status` enum('Pending','Submitted','Missed') DEFAULT 'Pending',
  `Grade` decimal(5,2) DEFAULT NULL,
  `Feedback` text,
  `UploadSubmission` text,
  `IsGraded` tinyint NOT NULL DEFAULT '0',
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `IsGradedByAI` tinyint NOT NULL DEFAULT '0',
  `SecurityStatus` varchar(20) DEFAULT 'None',
  `NeedsReview` tinyint(1) DEFAULT '0',
  `TimingStatus` enum('InTime','Overdue') DEFAULT NULL,
  PRIMARY KEY (`StudentHomeworkId`),
  UNIQUE KEY `unique_submission` (`ClassHomeworkId`,`StudentId`),
  KEY `fk_studenthomework_classhomework_idx` (`ClassHomeworkId`),
  KEY `fk_studenthomework_student_idx` (`StudentId`),
  CONSTRAINT `fk_studenthomework_classhomework` FOREIGN KEY (`ClassHomeworkId`) REFERENCES `class_homework` (`ClassHomeworkId`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_studenthomework_student` FOREIGN KEY (`StudentId`) REFERENCES `student` (`StudentId`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=101 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: student_homework_question
CREATE TABLE IF NOT EXISTS `student_homework_question` (
  `StudentHomeworkQuestionId` int NOT NULL AUTO_INCREMENT,
  `StudentHomeworkId` int NOT NULL,
  `QuestionNumber` int DEFAULT NULL,
  `Grade` decimal(3,1) DEFAULT NULL,
  `MaxGrade` decimal(3,0) DEFAULT NULL,
  `FeedBack` text,
  PRIMARY KEY (`StudentHomeworkQuestionId`),
  UNIQUE KEY `unique_question_grade` (`StudentHomeworkId`,`QuestionNumber`),
  KEY `fk_question_studenthomework_idx` (`StudentHomeworkId`),
  CONSTRAINT `fk_question_studenthomework` FOREIGN KEY (`StudentHomeworkId`) REFERENCES `student_homework` (`StudentHomeworkId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=755 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: student_parent_contact
CREATE TABLE IF NOT EXISTS `student_parent_contact` (
  `ContactId` int NOT NULL AUTO_INCREMENT,
  `StudentId` int NOT NULL,
  `Name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ParentRole` enum('Father','Mother','Guardian','Other') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Guardian',
  `ContactType` enum('Phone','Email') COLLATE utf8mb4_unicode_ci NOT NULL,
  `Contact` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `IsPrimary` tinyint(1) NOT NULL DEFAULT '0',
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ContactId`),
  KEY `idx_spc_student` (`StudentId`),
  KEY `idx_spc_student_type` (`StudentId`,`ContactType`),
  CONSTRAINT `fk_spc_student` FOREIGN KEY (`StudentId`) REFERENCES `student` (`StudentId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=31 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: teacher_agent_activity_log
CREATE TABLE IF NOT EXISTS `teacher_agent_activity_log` (
  `LogId` int NOT NULL AUTO_INCREMENT,
  `HubId` int NOT NULL,
  `UserId` int NOT NULL,
  `EventType` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Summary` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `DetailsJson` json DEFAULT NULL,
  `Status` enum('Success','Skipped','Failed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Success',
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`LogId`),
  KEY `idx_taal_hub_user` (`HubId`,`UserId`,`CreatedDate`),
  KEY `fk_taal_user` (`UserId`),
  CONSTRAINT `fk_taal_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_taal_user` FOREIGN KEY (`UserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=5 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: teacher_agent_config
CREATE TABLE IF NOT EXISTS `teacher_agent_config` (
  `ConfigId` int NOT NULL AUTO_INCREMENT,
  `HubId` int NOT NULL,
  `UserId` int NOT NULL,
  `AgentName` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ClassHub Copilot',
  `IsEnabled` tinyint(1) NOT NULL DEFAULT '1',
  `CanReadClassesSchedule` tinyint(1) NOT NULL DEFAULT '1',
  `CanReadHomework` tinyint(1) NOT NULL DEFAULT '1',
  `CanReadNotifications` tinyint(1) NOT NULL DEFAULT '1',
  `CanReadAttendanceGrades` tinyint(1) NOT NULL DEFAULT '1',
  `CanTriggerAutoGrading` tinyint(1) NOT NULL DEFAULT '1',
  `CanDraftLeaveRequest` tinyint(1) NOT NULL DEFAULT '1',
  `CanSendTelegramReminder` tinyint(1) NOT NULL DEFAULT '1',
  `AutoBriefingOnHubEnter` tinyint(1) NOT NULL DEFAULT '1',
  `LastBriefingDate` date DEFAULT NULL,
  `AutoGradeEnabled` tinyint(1) NOT NULL DEFAULT '0',
  `AutoGradeThreshold` int NOT NULL DEFAULT '5',
  `AutoGradeClassIds` json DEFAULT NULL,
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ConfigId`),
  UNIQUE KEY `uq_agent_hub_user` (`HubId`,`UserId`),
  KEY `fk_tac_user` (`UserId`),
  CONSTRAINT `fk_tac_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_tac_user` FOREIGN KEY (`UserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: teacher_agent_conversation
CREATE TABLE IF NOT EXISTS `teacher_agent_conversation` (
  `ConversationId` int NOT NULL AUTO_INCREMENT,
  `HubId` int NOT NULL,
  `UserId` int NOT NULL,
  `Title` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'New Conversation',
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`ConversationId`),
  KEY `idx_taconv_hub_user` (`HubId`,`UserId`,`UpdatedDate`),
  KEY `fk_taconv_user` (`UserId`),
  CONSTRAINT `fk_taconv_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_taconv_user` FOREIGN KEY (`UserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: teacher_agent_message
CREATE TABLE IF NOT EXISTS `teacher_agent_message` (
  `MessageId` int NOT NULL AUTO_INCREMENT,
  `ConversationId` int NOT NULL,
  `Role` enum('user','assistant') COLLATE utf8mb4_unicode_ci NOT NULL,
  `Content` mediumtext COLLATE utf8mb4_unicode_ci NOT NULL,
  `PartsJson` longtext COLLATE utf8mb4_unicode_ci,
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`MessageId`),
  KEY `idx_tam_conv` (`ConversationId`,`MessageId`),
  CONSTRAINT `fk_tam_conv` FOREIGN KEY (`ConversationId`) REFERENCES `teacher_agent_conversation` (`ConversationId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: teacher_clock_in
CREATE TABLE IF NOT EXISTS `teacher_clock_in` (
  `ClockInId` int NOT NULL AUTO_INCREMENT,
  `HubId` int NOT NULL,
  `ClassId` int NOT NULL,
  `TeacherUserId` int NOT NULL,
  `SessionDate` date NOT NULL,
  `DayOfWeek` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `SessionStartTime` time NOT NULL,
  `SessionEndTime` time NOT NULL,
  `ClockInTime` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `Status` enum('OnTime','Late') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'OnTime',
  `VerificationMethod` enum('FaceBiometric') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'FaceBiometric',
  `IsOnline` tinyint(1) NOT NULL DEFAULT '0',
  `MeetingProvider` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `MeetingRoomName` varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `MeetingUrl` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `RecordingUrl` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `RecordingPublicId` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `RecordingDurationSec` int DEFAULT NULL,
  `RecordedAt` datetime DEFAULT NULL,
  `MatchDistance` decimal(5,4) DEFAULT NULL,
  `Notes` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`ClockInId`),
  UNIQUE KEY `uq_teacher_session_clockin` (`ClassId`,`TeacherUserId`,`SessionDate`,`SessionStartTime`),
  KEY `idx_tci_hub_date` (`HubId`,`SessionDate`),
  KEY `idx_tci_teacher` (`TeacherUserId`,`SessionDate`),
  CONSTRAINT `fk_tci_class` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE,
  CONSTRAINT `fk_tci_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_tci_teacher` FOREIGN KEY (`TeacherUserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: teacher_leave_request
CREATE TABLE IF NOT EXISTS `teacher_leave_request` (
  `LeaveRequestId` int NOT NULL AUTO_INCREMENT,
  `HubId` int NOT NULL,
  `ClassId` int NOT NULL,
  `TeacherUserId` int NOT NULL,
  `LeaveDate` date NOT NULL,
  `DayOfWeek` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `StartTime` time NOT NULL,
  `EndTime` time NOT NULL,
  `Reason` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `CompensationType` enum('ExtendCycle','MakeupSession') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ExtendCycle',
  `ProposedMakeupDate` date DEFAULT NULL,
  `ProposedMakeupStartTime` time DEFAULT NULL,
  `ProposedMakeupEndTime` time DEFAULT NULL,
  `AffectedCycleNumber` int DEFAULT NULL,
  `ExtendedDays` int NOT NULL DEFAULT '0',
  `Status` enum('Pending','Approved','Rejected') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Pending',
  `ReviewedByUserId` int DEFAULT NULL,
  `ReviewNote` text COLLATE utf8mb4_unicode_ci,
  `ReviewedAt` datetime DEFAULT NULL,
  `CreatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `UpdatedDate` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`LeaveRequestId`),
  KEY `idx_tlr_hub_status` (`HubId`,`Status`),
  KEY `idx_tlr_teacher` (`TeacherUserId`),
  KEY `idx_tlr_class_status` (`ClassId`,`Status`),
  KEY `idx_tlr_hub_date` (`HubId`,`LeaveDate`),
  KEY `fk_tlr_reviewer` (`ReviewedByUserId`),
  CONSTRAINT `fk_tlr_class` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE,
  CONSTRAINT `fk_tlr_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_tlr_reviewer` FOREIGN KEY (`ReviewedByUserId`) REFERENCES `user` (`UserId`) ON DELETE SET NULL,
  CONSTRAINT `fk_tlr_teacher` FOREIGN KEY (`TeacherUserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=3 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: tuition_transaction
CREATE TABLE IF NOT EXISTS `tuition_transaction` (
  `TransactionId` int NOT NULL AUTO_INCREMENT,
  `IdempotencyKey` varchar(128) NOT NULL,
  `PaymentOrderId` int NOT NULL,
  `StudentId` int NOT NULL,
  `HubId` int NOT NULL,
  `Amount` decimal(15,0) NOT NULL,
  `PaymentMethod` varchar(50) NOT NULL DEFAULT 'VietQR',
  `BankTransactionRef` varchar(100) DEFAULT NULL,
  `Status` enum('Success','Refunded','Failed') NOT NULL DEFAULT 'Success',
  `PaidAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `RawPayload` json DEFAULT NULL,
  PRIMARY KEY (`TransactionId`),
  UNIQUE KEY `uniq_tx_idempotency` (`IdempotencyKey`),
  KEY `idx_tx_hub_date` (`HubId`,`PaidAt`),
  KEY `idx_tx_student` (`StudentId`),
  KEY `fk_tx_order` (`PaymentOrderId`),
  CONSTRAINT `fk_tx_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_tx_order` FOREIGN KEY (`PaymentOrderId`) REFERENCES `payment_order` (`PaymentOrderId`) ON DELETE CASCADE,
  CONSTRAINT `fk_tx_student` FOREIGN KEY (`StudentId`) REFERENCES `student` (`StudentId`) ON DELETE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=8 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: user
CREATE TABLE IF NOT EXISTS `user` (
  `UserId` int NOT NULL AUTO_INCREMENT,
  `Name` varchar(45) NOT NULL,
  `Email` varchar(255) NOT NULL,
  `HashedPassword` text NOT NULL,
  `Address` text,
  `Phone` varchar(10) DEFAULT NULL,
  `IsAdmin` tinyint NOT NULL DEFAULT '0',
  `Role` enum('Teacher','Student','Admin') DEFAULT NULL,
  `FaceDescriptor` text,
  `FaceImageUrl` varchar(500) DEFAULT NULL,
  `FaceImagePublicId` varchar(255) DEFAULT NULL,
  `TelegramUserId` varchar(64) DEFAULT NULL,
  `TelegramUsername` varchar(100) DEFAULT NULL,
  PRIMARY KEY (`UserId`),
  UNIQUE KEY `Email_UNIQUE` (`Email`)
) ENGINE=InnoDB AUTO_INCREMENT=9 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Table: class_online_dispatch_log
CREATE TABLE IF NOT EXISTS `class_online_dispatch_log` (
  `DispatchId` int NOT NULL AUTO_INCREMENT,
  `HubId` int NOT NULL,
  `ClassId` int NOT NULL,
  `SessionDate` date NOT NULL,
  `SessionStartTime` time NOT NULL,
  `SessionEndTime` time NOT NULL,
  `MeetingProvider` varchar(40) DEFAULT NULL,
  `MeetingRoomName` varchar(150) DEFAULT NULL,
  `MeetingUrl` varchar(500) NOT NULL,
  `TelegramChatId` varchar(100) DEFAULT NULL,
  `TelegramMessageId` varchar(100) DEFAULT NULL,
  `SentAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`DispatchId`),
  UNIQUE KEY `uq_class_session_dispatch` (`ClassId`,`SessionDate`,`SessionStartTime`),
  KEY `idx_codl_hub_date` (`HubId`,`SessionDate`),
  CONSTRAINT `fk_codl_class` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE,
  CONSTRAINT `fk_codl_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: ai_grading_job
CREATE TABLE IF NOT EXISTS `ai_grading_job` (
  `JobId` int NOT NULL AUTO_INCREMENT,
  `HubId` int NOT NULL,
  `ClassId` int NOT NULL,
  `ClassHomeworkId` int NOT NULL,
  `TriggeredByUserId` int NOT NULL,
  `TriggerSource` enum('threshold_rule','agent_chat','manual_batch','manual_retry') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'threshold_rule',
  `Status` enum('Queued','Running','Completed','Skipped','Failed') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Queued',
  `PendingCount` int NOT NULL DEFAULT '0',
  `Threshold` int DEFAULT NULL,
  `TotalBatches` int NOT NULL DEFAULT '1',
  `CompletedBatches` int NOT NULL DEFAULT '0',
  `FailedBatches` int NOT NULL DEFAULT '0',
  `QueueProvider` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'vercel_queue',
  `GradedCount` int NOT NULL DEFAULT '0',
  `NeedsReviewCount` int NOT NULL DEFAULT '0',
  `ModelUsed` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ErrorMessage` text COLLATE utf8mb4_unicode_ci,
  `CreatedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `StartedAt` datetime DEFAULT NULL,
  `CompletedAt` datetime DEFAULT NULL,
  PRIMARY KEY (`JobId`),
  KEY `idx_agj_hw_status` (`ClassHomeworkId`,`Status`),
  KEY `idx_agj_hub_created` (`HubId`,`CreatedAt`),
  CONSTRAINT `fk_agj_ch` FOREIGN KEY (`ClassHomeworkId`) REFERENCES `class_homework` (`ClassHomeworkId`) ON DELETE CASCADE,
  CONSTRAINT `fk_agj_class` FOREIGN KEY (`ClassId`) REFERENCES `class` (`ClassId`) ON DELETE CASCADE,
  CONSTRAINT `fk_agj_hub` FOREIGN KEY (`HubId`) REFERENCES `hub` (`HubId`) ON DELETE CASCADE,
  CONSTRAINT `fk_agj_user` FOREIGN KEY (`TriggeredByUserId`) REFERENCES `user` (`UserId`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: schema_migrations
CREATE TABLE IF NOT EXISTS `schema_migrations` (
  `Filename` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `Checksum` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `AppliedAt` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`Filename`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed system permissions
INSERT IGNORE INTO `permissions` (`PermissionId`, `Code`, `Description`) VALUES
(22, 'CREATE_CLASS', 'Create new classes'),
(23, 'EDIT_CLASS', 'Edit existing classes'),
(24, 'VIEW_CLASS', 'View classes'),
(25, 'DELETE_CLASS', 'Delete classes'),
(26, 'VIEW_ALL_CLASS', 'View all classes in hub'),
(27, 'CREATE_STUDENT', 'Create new students in hub'),
(28, 'ADD_STUDENT_CLASS', 'Add students to classes'),
(29, 'REMOVE_STUDENT_CLASS', 'Remove students from classes'),
(30, 'REMOVE_STUDENT', 'Remove students from hub'),
(31, 'VIEW_STUDENT', 'View student information'),
(32, 'EDIT_STUDENT', 'Edit student information'),
(33, 'TAKE_ATTENDANCE', 'Record attendance'),
(34, 'VIEW_ATTENDANCE', 'View attendance records'),
(35, 'EDIT_ATTENDANCE', 'Edit attendance records'),
(36, 'CREATE_HOMEWORK', 'Create homework assignments'),
(37, 'ASSIGN_HOMEWORK', 'Assign homework to classes'),
(38, 'EDIT_HOMEWORK', 'Edit homework assignments'),
(39, 'DELETE_HOMEWORK', 'Delete homework assignments'),
(40, 'VIEW_HOMEWORK', 'View homework assignments'),
(41, 'GRADE_HOMEWORK', 'Grade student homework submissions'),
(42, 'SET_KEY_ANSWER_HOMEWORK', 'Set answer keys for homework'),
(43, 'EDIT_FACE_AUTH_HOMEWORK', 'Toggle face authentication on homework'),
(44, 'EDIT_MEMBER', 'Edit teacher permissions and roles'),
(45, 'VIEW_TEACHER', 'View teacher information'),
(46, 'ADD_TEACHER', 'Add teachers to hub'),
(47, 'VIEW_HUB', 'Basic access to hub'),
(48, 'MANAGE_HUB', 'Full hub management'),
(49, 'TUITION_MANAGEMENT', 'Manage tuition fee and process cash/offline transfers (Cashier)');

SET FOREIGN_KEY_CHECKS = 1;
