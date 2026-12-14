import pool from "@/lib/db";

export const SANDBOX_HUB_NAME = "Admin QA Sandbox Hub";
export const SANDBOX_HUB_DESC = "Isolated sandbox hub for Admin QA test cases";
export const SANDBOX_CLASS_NAME = "QA-101: AI Grading Sandbox";

export const SANDBOX_STUDENTS = [
  "QA Student 01",
  "QA Student 02",
  "QA Student 03",
  "QA Student 04",
  "QA Student 05",
  "QA Student 06",
  "QA Student 07",
  "QA Student 08",
  "QA Student 09",
  "QA Student 10",
] as const;

export const STATIC_TEST_CASES = {
  ai_auto_grading: {
    title: "[TC-01] AI Auto-Grading Sandbox Quiz",
    publicCode: "QATC1",
  },
  ai_threshold_trigger: {
    title: "[TC-02] Auto-Trigger N-Submissions Quiz",
    publicCode: "QATC2",
  },
} as const;

export const STATIC_SANDBOX_CLASSES = {
  recurring_invoice: {
    name: "QA-102: Recurring Billing Sandbox",
  },
  teacher_clock_in: {
    name: "QA-103: Teacher Clock-In Sandbox",
  },
  telegram_online_dispatch: {
    name: "QA-104: Telegram Dispatch Sandbox",
  },
} as const;

export type StaticTestCaseKey = keyof typeof STATIC_TEST_CASES;

export interface AdminSandboxInfo {
  hubId: number;
  hubName: string;
  classId: number;
  className: string;
  teacherUserId: number;
  studentCount: number;
  students: Array<{ studentId: number; name: string }>;
}

/**
 * Ensures the signed-in System Admin has a dedicated, isolated Sandbox Hub,
 * Hub Owner role, Sandbox Class (Flexible tuition so billing crons ignore it),
 * and 10 enrolled QA Students. Never touches any other Hub or Class.
 */
export async function ensureAdminSandbox(
  adminUserId: number
): Promise<AdminSandboxInfo> {
  // 1. Find or create Sandbox Hub
  const [hubRows]: any[] = await pool.query(
    `SELECT HubId, Name, IsDeleted FROM hub WHERE Name = ? LIMIT 1`,
    [SANDBOX_HUB_NAME]
  );

  let hubId: number;
  if (hubRows.length === 0) {
    const [hubInsert]: any = await pool.query(
      `INSERT INTO hub (Name, Description, IsDeleted) VALUES (?, ?, 0)`,
      [SANDBOX_HUB_NAME, SANDBOX_HUB_DESC]
    );
    hubId = Number(hubInsert.insertId);
  } else {
    hubId = Number(hubRows[0].HubId);
    if (Number(hubRows[0].IsDeleted) !== 0) {
      await pool.query(`UPDATE hub SET IsDeleted = 0 WHERE HubId = ?`, [hubId]);
    }
  }

  // 2. Ensure adminUserId is legitimate Owner of this Sandbox Hub only
  const [roleRows]: any[] = await pool.query(
    `SELECT HubRoleId, Role, IsOwner FROM hub_role WHERE HubId = ? AND UserId = ? LIMIT 1`,
    [hubId, adminUserId]
  );
  if (roleRows.length === 0) {
    await pool.query(
      `INSERT INTO hub_role (HubId, UserId, Role, IsOwner) VALUES (?, ?, 'Owner', 1)`,
      [hubId, adminUserId]
    );
  } else if (Number(roleRows[0].IsOwner) !== 1 || roleRows[0].Role !== "Owner") {
    await pool.query(
      `UPDATE hub_role SET Role = 'Owner', IsOwner = 1 WHERE HubRoleId = ?`,
      [roleRows[0].HubRoleId]
    );
  }

  // 3. Find or create Sandbox Class (Monthly tuition for realistic recurring billing)
  const DEFAULT_SANDBOX_TUITION = 1500000;
  const [classRows]: any[] = await pool.query(
    `SELECT ClassId, Name, TeacherUserId, Status, StartDate, Tuition, TuitionType
     FROM class
     WHERE HubId = ? AND Name = ?
     LIMIT 1`,
    [hubId, SANDBOX_CLASS_NAME]
  );

  let classId: number;
  let classStartDate: Date | string = new Date();
  let classTuition = DEFAULT_SANDBOX_TUITION;

  if (classRows.length === 0) {
    const [clsInsert]: any = await pool.query(
      `INSERT INTO class (Name, StartDate, EndDate, TeacherUserId, AssistantUserId, Status, Base, Tuition, TuitionType, Subject, HubId, BillingIntervalMonths)
       VALUES (?, CURDATE(), NULL, ?, NULL, 'Active', 'QA Sandbox Room', ?, 'Monthly', 'Mathematics', ?, 1)`,
      [SANDBOX_CLASS_NAME, adminUserId, DEFAULT_SANDBOX_TUITION, hubId]
    );
    classId = Number(clsInsert.insertId);
  } else {
    classId = Number(classRows[0].ClassId);
    classStartDate = classRows[0].StartDate || new Date();
    classTuition = Number(classRows[0].Tuition || 0) || DEFAULT_SANDBOX_TUITION;

    if (
      Number(classRows[0].TeacherUserId) !== adminUserId ||
      classRows[0].Status !== "Active" ||
      Number(classRows[0].Tuition || 0) === 0 ||
      classRows[0].TuitionType !== "Monthly"
    ) {
      await pool.query(
        `UPDATE class SET TeacherUserId = ?, Status = 'Active', Tuition = ?, TuitionType = 'Monthly' WHERE ClassId = ?`,
        [adminUserId, classTuition, classId]
      );
    }
  }

  // 3b. Ensure Sandbox Class has default schedule rows (required by GET /api/get_classes INNER JOIN schedule)
  const [schedRows]: any[] = await pool.query(
    `SELECT COUNT(*) AS cnt FROM schedule WHERE ClassId = ?`,
    [classId]
  );
  if (Number(schedRows?.[0]?.cnt || 0) === 0) {
    await pool.query(
      `INSERT INTO schedule (DaysOfWeek, StartTime, EndTime, ClassId)
       VALUES ('Monday', '18:00:00', '19:30:00', ?), ('Wednesday', '18:00:00', '19:30:00', ?)`,
      [classId, classId]
    );
  }

  // 4. Ensure 10 static QA Students exist in Sandbox Hub and are enrolled in Sandbox Class
  const [existingStudents]: any[] = await pool.query(
    `SELECT StudentId, Name FROM student WHERE HubId = ? ORDER BY StudentId ASC`,
    [hubId]
  );

  const studentByName = new Map<string, number>();
  for (const s of existingStudents) {
    studentByName.set(String(s.Name), Number(s.StudentId));
  }

  const students: Array<{ studentId: number; name: string }> = [];
  for (const name of SANDBOX_STUDENTS) {
    let studentId = studentByName.get(name);
    if (!studentId) {
      const [stInsert]: any = await pool.query(
        `INSERT INTO student (Name, DateOfBirth, EnrollDate, Status, HubId)
         VALUES (?, '2008-01-01', CURDATE(), 'Studying', ?)`,
        [name, hubId]
      );
      studentId = Number(stInsert.insertId);
    }
    students.push({ studentId, name });
  }

  const [enrolledRows]: any[] = await pool.query(
    `SELECT StudentId FROM class_student WHERE ClassId = ?`,
    [classId]
  );
  const enrolledSet = new Set<number>(
    enrolledRows.map((r: any) => Number(r.StudentId))
  );

  const missingEnrollments = students
    .filter((s) => !enrolledSet.has(s.studentId))
    .map((s) => [classId, s.studentId]);

  if (missingEnrollments.length > 0) {
    await pool.query(
      `INSERT INTO class_student (ClassId, StudentId, EnrollDate)
       VALUES ${missingEnrollments.map(() => "(?, ?, CURDATE())").join(", ")}`,
      missingEnrollments.flat()
    );
  }

  // 5. Ensure every enrolled QA student has a Cycle 1 (Version = 1) invoice
  const [existingInvRows]: any[] = await pool.query(
    `SELECT StudentId FROM invoice WHERE ClassId = ? AND Version = 1`,
    [classId]
  );
  const invoicedSet = new Set<number>(
    existingInvRows.map((r: any) => Number(r.StudentId))
  );

  const startDateObj = new Date(classStartDate);
  const dueDateObj = new Date(startDateObj.getTime() + 14 * 24 * 60 * 60 * 1000);
  const dueDateStr = dueDateObj.toISOString().slice(0, 10);

  const missingInvoices = students
    .filter((s) => !invoicedSet.has(s.studentId))
    .map((s) => [classId, s.studentId, 0, 1, classTuition, dueDateStr]);

  if (missingInvoices.length > 0) {
    await pool.query(
      `INSERT INTO invoice (ClassId, StudentId, IsPaid, Version, Amount, DueDate, CreatedDate, UpdatedDate)
       VALUES ${missingInvoices.map(() => "(?, ?, ?, ?, ?, ?, NOW(), NOW())").join(", ")}`,
      missingInvoices.flat()
    );
  }

  return {
    hubId,
    hubName: SANDBOX_HUB_NAME,
    classId,
    className: SANDBOX_CLASS_NAME,
    teacherUserId: adminUserId,
    studentCount: students.length,
    students,
  };
}
